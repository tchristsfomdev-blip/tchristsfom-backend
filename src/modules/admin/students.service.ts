import type { Prisma } from "@prisma/client";
import { buildCertificateNumber } from "../../lib/certificate-number.js";
import { assertCanIssue, assertCanRevoke } from "../../lib/cert-status.js";
import { parseIsoDateOnly } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import { listResponse, paginate } from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";
import { advanceSrNoPast, nextSrNo } from "../../lib/sequence.js";
import { logActivity } from "./activity.js";
import type {
  createStudentCertSchema,
  createStudentSchema,
  patchStudentCertSchema,
  patchStudentSchema,
  studentsQuerySchema,
} from "./students.schemas.js";
import type { z } from "zod";

type CreateStudentInput = z.infer<typeof createStudentSchema>;
type PatchStudentInput = z.infer<typeof patchStudentSchema>;
type StudentsQuery = z.infer<typeof studentsQuerySchema>;
type CreateCertInput = z.infer<typeof createStudentCertSchema>;
type PatchCertInput = z.infer<typeof patchStudentCertSchema>;

async function getDefaultCpdRef(tx: Prisma.TransactionClient | typeof prisma) {
  const settings = await tx.orgSettings.findUnique({ where: { id: 1 } });
  return settings?.defaultCpdRef ?? "";
}

export async function listStudents(query: StudentsQuery) {
  const { skip, take } = paginate(query.page, query.pageSize);
  const where: Prisma.StudentWhereInput = {
    deletedAt: null,
    ...(query.status ? { status: query.status } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { email: { contains: query.q, mode: "insensitive" } },
            { studentId: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(query.certificationId
      ? {
          certifications: {
            some: {
              certificationId: query.certificationId,
              deletedAt: null,
            },
          },
        }
      : {}),
  };

  const orderBy: Prisma.StudentOrderByWithRelationInput = {
    [query.sort]: query.dir,
  };

  const [data, total] = await Promise.all([
    prisma.student.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        certifications: {
          where: { deletedAt: null },
          include: { certification: true },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    prisma.student.count({ where }),
  ]);

  return listResponse(data, total, query.page, query.pageSize);
}

export async function createStudent(
  input: CreateStudentInput,
  actorUserId: string,
) {
  const cert = await prisma.certification.findUnique({
    where: { id: input.certificationId },
  });
  if (!cert || !cert.active) {
    throw new AppError(400, "Invalid certification");
  }

  const studentId = input.studentId?.trim() || null;

  if (studentId) {
    const dup = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM students
      WHERE deleted_at IS NULL
        AND student_id IS NOT NULL
        AND lower(trim(student_id)) = ${studentId.toLowerCase()}
      LIMIT 1
    `;
    if (dup.length) {
      throw new AppError(409, "Student ID already exists");
    }
  }

  return prisma.$transaction(async (tx) => {
    const cpdRef =
      input.cpdRef !== undefined && input.cpdRef !== null && input.cpdRef !== ""
        ? input.cpdRef
        : await getDefaultCpdRef(tx);
    const srNo = await nextSrNo(tx);
    const certificateNo = buildCertificateNumber(cpdRef, input.rNr, srNo);

    const student = await tx.student.create({
      data: {
        name: input.name,
        email: input.email ?? null,
        phone: input.phone ?? null,
        studentId,
        dateOfBirth: input.dateOfBirth
          ? parseIsoDateOnly(input.dateOfBirth)
          : null,
      },
    });

    const studentCert = await tx.studentCertification.create({
      data: {
        studentId: student.id,
        certificationId: input.certificationId,
        cpdRef,
        rNr: input.rNr,
        srNo,
        duration: input.duration,
        startDate: parseIsoDateOnly(input.startDate),
        completionDate: parseIsoDateOnly(input.completionDate),
        certificateNo,
        remarks: input.remarks ?? null,
        status: "pending",
      },
      include: { certification: true },
    });

    await logActivity(tx, {
      studentId: student.id,
      label: "Student created",
      detail: `Created with certification ${cert.title}`,
      actorUserId,
    });

    return { student, certification: studentCert };
  });
}

export async function getStudent(id: string) {
  const student = await prisma.student.findFirst({
    where: { id, deletedAt: null },
    include: {
      certifications: {
        where: { deletedAt: null },
        include: { certification: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!student) throw new AppError(404, "Student not found");
  return student;
}

export async function patchStudent(
  id: string,
  input: PatchStudentInput,
  actorUserId: string,
) {
  await getStudent(id);

  if (input.studentId) {
    const trimmed = input.studentId.trim();
    const dup = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM students
      WHERE deleted_at IS NULL
        AND student_id IS NOT NULL
        AND lower(trim(student_id)) = ${trimmed.toLowerCase()}
        AND id <> ${id}
      LIMIT 1
    `;
    if (dup.length) {
      throw new AppError(409, "Student ID already exists");
    }
  }

  const student = await prisma.student.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.studentId !== undefined
        ? { studentId: input.studentId?.trim() || null }
        : {}),
      ...(input.dateOfBirth !== undefined
        ? {
            dateOfBirth: input.dateOfBirth
              ? parseIsoDateOnly(input.dateOfBirth)
              : null,
          }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });

  await logActivity(prisma, {
    studentId: id,
    label: "Student updated",
    detail: "Student record updated",
    actorUserId,
  });

  return student;
}

export async function softDeleteStudent(id: string, actorUserId: string) {
  await getStudent(id);
  await prisma.$transaction(async (tx) => {
    await tx.student.update({
      where: { id },
      data: { deletedAt: new Date(), status: "inactive" },
    });
    await tx.studentCertification.updateMany({
      where: { studentId: id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    await logActivity(tx, {
      studentId: id,
      label: "Student deleted",
      detail: "Student soft-deleted; related certifications hidden",
      actorUserId,
    });
  });
}

export async function bulkDeleteStudents(ids: string[], actorUserId: string) {
  const unique = [...new Set(ids)];
  await prisma.$transaction(async (tx) => {
    await tx.student.updateMany({
      where: { id: { in: unique }, deletedAt: null },
      data: { deletedAt: new Date(), status: "inactive" },
    });
    await tx.studentCertification.updateMany({
      where: { studentId: { in: unique }, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    for (const id of unique) {
      await logActivity(tx, {
        studentId: id,
        label: "Student deleted",
        detail: "Bulk soft-delete",
        actorUserId,
      });
    }
  });
  return { deleted: unique.length };
}

export async function listStudentCerts(studentId: string) {
  await getStudent(studentId);
  return prisma.studentCertification.findMany({
    where: { studentId, deletedAt: null },
    include: { certification: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function addStudentCert(
  studentId: string,
  input: CreateCertInput,
  actorUserId: string,
) {
  await getStudent(studentId);
  const cert = await prisma.certification.findUnique({
    where: { id: input.certificationId },
  });
  if (!cert || !cert.active) {
    throw new AppError(400, "Invalid certification");
  }

  return prisma.$transaction(async (tx) => {
    const cpdRef =
      input.cpdRef !== undefined && input.cpdRef !== null && input.cpdRef !== ""
        ? input.cpdRef
        : await getDefaultCpdRef(tx);
    const srNo = await nextSrNo(tx);
    const certificateNo =
      input.certificateNo?.trim() ||
      buildCertificateNumber(cpdRef, input.rNr, srNo);

    const existing = await tx.studentCertification.findUnique({
      where: { certificateNo },
    });
    if (existing) {
      throw new AppError(409, "Certificate number already exists");
    }

    const row = await tx.studentCertification.create({
      data: {
        studentId,
        certificationId: input.certificationId,
        cpdRef,
        rNr: input.rNr,
        srNo,
        duration: input.duration,
        startDate: parseIsoDateOnly(input.startDate),
        completionDate: parseIsoDateOnly(input.completionDate),
        certificateNo,
        remarks: input.remarks ?? null,
        status: input.status ?? "pending",
      },
      include: { certification: true },
    });

    await logActivity(tx, {
      studentId,
      label: "Certification added",
      detail: cert.title,
      actorUserId,
    });

    return row;
  });
}

export async function patchStudentCert(
  id: string,
  input: PatchCertInput,
  actorUserId: string,
) {
  const row = await prisma.studentCertification.findFirst({
    where: { id, deletedAt: null },
  });
  if (!row) throw new AppError(404, "Record not found");

  if (input.certificateNo) {
    const clash = await prisma.studentCertification.findFirst({
      where: {
        certificateNo: input.certificateNo,
        NOT: { id },
      },
    });
    if (clash) throw new AppError(409, "Certificate number already exists");
  }

  const cpdRef = input.cpdRef ?? row.cpdRef;
  const rNr = input.rNr ?? row.rNr;
  let certificateNo = input.certificateNo ?? row.certificateNo;

  // Rebuild if cpd/rNr changed and certificateNo not explicitly set
  if ((input.cpdRef || input.rNr) && !input.certificateNo) {
    certificateNo = buildCertificateNumber(cpdRef, rNr, row.srNo);
  }

  const updated = await prisma.studentCertification.update({
    where: { id },
    data: {
      ...(input.certificationId
        ? { certificationId: input.certificationId }
        : {}),
      ...(input.duration ? { duration: input.duration } : {}),
      ...(input.startDate
        ? { startDate: parseIsoDateOnly(input.startDate) }
        : {}),
      ...(input.completionDate
        ? { completionDate: parseIsoDateOnly(input.completionDate) }
        : {}),
      ...(input.rNr ? { rNr: input.rNr } : {}),
      ...(input.remarks !== undefined ? { remarks: input.remarks } : {}),
      ...(input.cpdRef !== undefined ? { cpdRef: input.cpdRef } : {}),
      ...(input.status ? { status: input.status } : {}),
      certificateNo,
    },
    include: { certification: true },
  });

  await logActivity(prisma, {
    studentId: row.studentId,
    label: "Certification updated",
    detail: updated.certificateNo,
    actorUserId,
  });

  return updated;
}

export async function issueStudentCert(id: string, actorUserId: string) {
  const row = await prisma.studentCertification.findFirst({
    where: { id, deletedAt: null },
  });
  if (!row) throw new AppError(404, "Record not found");
  assertCanIssue(row.status);

  const updated = await prisma.studentCertification.update({
    where: { id },
    data: { status: "issued", issuedAt: new Date() },
    include: { certification: true },
  });

  await logActivity(prisma, {
    studentId: row.studentId,
    label: "Certificate issued",
    detail: updated.certificateNo,
    actorUserId,
  });

  return updated;
}

export async function revokeStudentCert(id: string, actorUserId: string) {
  const row = await prisma.studentCertification.findFirst({
    where: { id, deletedAt: null },
  });
  if (!row) throw new AppError(404, "Record not found");
  assertCanRevoke(row.status);

  const updated = await prisma.studentCertification.update({
    where: { id },
    data: { status: "revoked" },
    include: { certification: true },
  });

  await logActivity(prisma, {
    studentId: row.studentId,
    label: "Certificate revoked",
    detail: updated.certificateNo,
    actorUserId,
  });

  return updated;
}

export async function listActivity(studentId: string) {
  await getStudent(studentId);
  return prisma.activityEvent.findMany({
    where: { studentId },
    orderBy: { at: "desc" },
    include: { actor: { select: { id: true, name: true, email: true } } },
  });
}

export { advanceSrNoPast, nextSrNo, getDefaultCpdRef };
