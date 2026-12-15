import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { adminRecipients, renderDetails, sendMailInBackground } from "../../lib/mailer.js";
import type { VerificationBody } from "./verification.schemas.js";

const STATUS_LABEL: Record<string, string> = {
  not_verified: "Not verified",
  unable_to_process: "Unable to process",
};

const PURPOSE_LABEL: Record<string, string> = {
  employment: "Employment",
  admission: "Admission",
  other: "Other",
};

/**
 * Emails the admin (only when VERIFICATION_ESCALATION_EMAIL is on) when a public certificate check does not come back as
 * verified, with the requester's details so the team can follow up.
 * The details are only emailed, never stored (VerificationEvent keeps no DOB
 * or full name).
 */
export function escalateVerification(input: {
  body: VerificationBody;
  reference: string;
  status: "not_verified" | "unable_to_process";
  checkedAt: string;
  ip: string | null;
  reason: string;
}) {
  // The website sends escalations; see VERIFICATION_ESCALATION_EMAIL.
  if (!env.VERIFICATION_ESCALATION_EMAIL) return;

  const to = adminRecipients();
  if (to.length === 0) {
    logger.warn(
      { reference: input.reference },
      "ADMIN_NOTIFY_EMAIL is not set; verification escalation not emailed",
    );
    return;
  }

  const { requester, student } = input.body;
  const statusLabel = STATUS_LABEL[input.status] ?? input.status;
  const { text, html } = renderDetails(
    "Certificate verification needs attention",
    `A certificate check on the website came back as "${statusLabel}". Reply to this email to contact the requester.`,
    [
      ["Reference", input.reference],
      ["Result", statusLabel],
      ["Reason", input.reason],
      ["Checked at", input.checkedAt],
      ["Requester name", requester.name],
      ["Organisation", requester.organisation],
      ["Requester email", requester.email],
      ["Purpose", PURPOSE_LABEL[requester.purpose] ?? requester.purpose],
      ["Student name entered", student.fullName],
      ["Student ID entered", student.studentId],
      ["Date of birth entered", student.dateOfBirth],
      ["Requester IP", input.ip ?? ""],
    ],
  );

  sendMailInBackground(
    {
      to,
      subject: `[Verification ${statusLabel}] ${student.fullName} (${input.reference})`,
      text,
      html,
      replyTo: requester.email,
    },
    { reference: input.reference },
  );
}
