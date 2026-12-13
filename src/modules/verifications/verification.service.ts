import type { VerificationStatus } from "@prisma/client";
import { randomAlphanumeric } from "../../lib/crypto.js";
import { parseIsoDateOnly } from "../../lib/dates.js";
import { logger } from "../../lib/logger.js";
import { escalateVerification } from "./verification.escalation.js";
import { normalizeKey, normalizeWhitespace } from "../../lib/normalize.js";
import { prisma } from "../../lib/prisma.js";
import type { VerificationBody } from "./verification.schemas.js";

function buildReference(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `SV-${y}${m}${d}-${randomAlphanumeric(6)}`;
}

async function uniqueReference(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const reference = buildReference();
    const existing = await prisma.verificationEvent.findUnique({
      where: { reference },
    });
    if (!existing) return reference;
  }
  return buildReference() + randomAlphanumeric(2);
}

async function persistEvent(data: {
  reference: string;
  requesterName: string;
  requesterOrg: string;
  requesterEmail: string;
  purpose: string;
  studentIdInput: string;
  status: VerificationStatus;
  ip: string | null;
  studentId?: string | null;
}) {
  try {
    await prisma.verificationEvent.create({
      data: {
        reference: data.reference,
        requesterName: data.requesterName,
        requesterOrg: data.requesterOrg,
        requesterEmail: data.requesterEmail,
        purpose: data.purpose,
        studentIdInput: data.studentIdInput,
        status: data.status,
        ip: data.ip,
        studentId: data.studentId ?? null,
      },
    });
  } catch (err) {
    logger.error({ err, reference: data.reference }, "Failed to persist VerificationEvent");
  }
}

function delayPadding(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function verifyStudent(
  body: VerificationBody,
  ip: string | null,
): Promise<{
  reference: string;
  status: "verified" | "not_verified" | "unable_to_process";
  checkedAt: string;
}> {
  const started = Date.now();
  const reference = await uniqueReference();
  const checkedAt = new Date().toISOString();

  const studentIdNorm = normalizeKey(body.student.studentId);
  const fullNameNorm = normalizeKey(body.student.fullName);
  const dob = parseIsoDateOnly(body.student.dateOfBirth);

  const baseEvent = {
    reference,
    requesterName: normalizeWhitespace(body.requester.name),
    requesterOrg: normalizeWhitespace(body.requester.organisation),
    requesterEmail: body.requester.email.trim().toLowerCase(),
    purpose: body.requester.purpose,
    studentIdInput: normalizeWhitespace(body.student.studentId),
    ip,
  };

  try {
    const matches = await prisma.$queryRaw<
      { id: string; name: string; date_of_birth: Date; status: string }[]
    >`
      SELECT id, name, date_of_birth, status::text
      FROM students
      WHERE deleted_at IS NULL
        AND student_id IS NOT NULL
        AND lower(trim(student_id)) = ${studentIdNorm}
        AND date_of_birth IS NOT NULL
    `;

    let status: VerificationStatus = "not_verified";
    let matchedStudentId: string | null = null;
    let reason = "No student record matches this student ID and date of birth.";

    if (matches.length > 1) {
      status = "unable_to_process";
      reason = "More than one student record has this student ID.";
    } else if (matches.length === 1) {
      const row = matches[0]!;
      const nameOk = normalizeKey(row.name) === fullNameNorm;
      const dobOk =
        row.date_of_birth.toISOString().slice(0, 10) ===
        body.student.dateOfBirth;
      const activeOk = row.status === "active";

      if (nameOk && dobOk && activeOk) {
        status = "verified";
        matchedStudentId = row.id;
      } else {
        status = "not_verified";
        const mismatches = [
          !nameOk && "name does not match",
          !dobOk && "date of birth does not match",
          !activeOk && "student record is inactive",
        ].filter(Boolean);
        reason = `A student record has this ID, but the ${mismatches.join(", ")}.`;
      }
    }

    await persistEvent({
      ...baseEvent,
      status,
      studentId: matchedStudentId,
    });

    if (status !== "verified") {
      escalateVerification({ body, reference, status, checkedAt, ip, reason });
    }

    // Approximate constant timing for match vs no-match paths
    const elapsed = Date.now() - started;
    if (elapsed < 80) await delayPadding(80 - elapsed);

    return { reference, status, checkedAt };
  } catch (err) {
    logger.error({ err, reference }, "Verification unexpected error");
    await persistEvent({
      ...baseEvent,
      status: "unable_to_process",
    });
    escalateVerification({
      body,
      reference,
      status: "unable_to_process",
      checkedAt,
      ip,
      reason: "The verification service hit an internal error (for example, the database was unreachable).",
    });
    return { reference, status: "unable_to_process", checkedAt };
  }
}
