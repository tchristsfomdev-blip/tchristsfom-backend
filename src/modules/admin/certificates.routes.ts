import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireStaff } from "../../middleware/auth.js";
import * as studentsService from "./students.service.js";

export const certificatesRouter = Router();

certificatesRouter.use(requireAuth, requireStaff);

certificatesRouter.get(
  "/preview-data",
  asyncHandler(async (req, res) => {
    const studentId = String(req.query.studentId ?? "");
    const recordId = String(req.query.recordId ?? "");
    if (!studentId || !recordId) {
      throw new AppError(400, "studentId and recordId are required");
    }

    const [student, record, settings] = await Promise.all([
      prisma.student.findFirst({ where: { id: studentId, deletedAt: null } }),
      prisma.studentCertification.findFirst({
        where: { id: recordId, studentId, deletedAt: null },
        include: { certification: true },
      }),
      prisma.orgSettings.findUnique({ where: { id: 1 } }),
    ]);

    if (!student || !record) {
      throw new AppError(404, "Student or certificate record not found");
    }

    res.json({
      studentName: student.name,
      certification: record.certification.title,
      duration: record.duration,
      completionDate: record.completionDate.toISOString().slice(0, 10),
      certificateNo: record.certificateNo,
      cpdRef: record.cpdRef,
      signatories: {
        authorised: settings?.signatoryAuthorised ?? "",
        academic: settings?.signatoryAcademic ?? "",
        accreditation: settings?.signatoryAccreditation ?? "",
      },
    });
  }),
);

certificatesRouter.post(
  "/issue",
  asyncHandler(async (req, res) => {
    const body = z.object({ recordId: z.string().min(1) }).parse(req.body);
    const row = await studentsService.issueStudentCert(
      body.recordId,
      req.user!.id,
    );
    res.json(row);
  }),
);

certificatesRouter.post(
  "/bulk-issue",
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        recordIds: z.array(z.string().min(1)).min(1).max(200),
      })
      .parse(req.body);

    const issued: string[] = [];
    const failed: { recordId: string; error: string }[] = [];

    for (const recordId of body.recordIds) {
      try {
        await studentsService.issueStudentCert(recordId, req.user!.id);
        issued.push(recordId);
      } catch (err) {
        failed.push({
          recordId,
          error: err instanceof Error ? err.message : "Failed",
        });
      }
    }

    res.json({ issued, failed });
  }),
);
