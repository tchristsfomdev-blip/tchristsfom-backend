import { Router } from "express";
import multer from "multer";
import { asyncHandler } from "../../lib/async-handler.js";

import { AppError } from "../../lib/errors.js";
import {
  requireAdmin,
  requireAuth,
  requireStaff,
} from "../../middleware/auth.js";
import {
  importStudents,
  jsonRowsToImportRows,
  parseUploadBuffer,
} from "./import.service.js";
import {
  bulkDeleteSchema,
  createStudentCertSchema,
  createStudentSchema,
  patchStudentCertSchema,
  patchStudentSchema,
  studentsQuerySchema,
} from "./students.schemas.js";
import * as studentsService from "./students.service.js";

export const studentsRouter = Router();
export const studentCertsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

studentsRouter.use(requireAuth, requireStaff);

studentsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const query = studentsQuerySchema.parse(req.query);
    const result = await studentsService.listStudents(query);
    res.json(result);
  }),
);

studentsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = createStudentSchema.parse(req.body);
    const result = await studentsService.createStudent(body, req.user!.id);
    res.status(201).json(result);
  }),
);

studentsRouter.post(
  "/bulk-delete",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = bulkDeleteSchema.parse(req.body);
    const result = await studentsService.bulkDeleteStudents(
      body.ids,
      req.user!.id,
    );
    res.json(result);
  }),
);

studentsRouter.post(
  "/import",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const importValidOnly =
      req.body?.importValidOnly === true ||
      req.body?.importValidOnly === "true" ||
      req.query.importValidOnly === "true";

    let rows;
    if (req.file) {
      rows = await parseUploadBuffer(req.file.buffer, req.file.originalname);
    } else if (Array.isArray(req.body?.rows)) {
      rows = jsonRowsToImportRows(req.body.rows);
    } else {
      throw new AppError(400, "Provide multipart file or JSON { rows }");
    }

    const result = await importStudents(rows, {
      importValidOnly,
      actorUserId: req.user!.id,
    });
    res.json(result);
  }),
);

studentsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const student = await studentsService.getStudent(req.params.id!);
    res.json(student);
  }),
);

studentsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const body = patchStudentSchema.parse(req.body);
    const student = await studentsService.patchStudent(
      req.params.id!,
      body,
      req.user!.id,
    );
    res.json(student);
  }),
);

studentsRouter.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    await studentsService.softDeleteStudent(req.params.id!, req.user!.id);
    res.json({ ok: true });
  }),
);

studentsRouter.get(
  "/:id/certifications",
  asyncHandler(async (req, res) => {
    const data = await studentsService.listStudentCerts(req.params.id!);
    res.json({ data });
  }),
);

studentsRouter.post(
  "/:id/certifications",
  asyncHandler(async (req, res) => {
    const body = createStudentCertSchema.parse(req.body);
    const row = await studentsService.addStudentCert(
      req.params.id!,
      body,
      req.user!.id,
    );
    res.status(201).json(row);
  }),
);

studentsRouter.get(
  "/:id/activity",
  asyncHandler(async (req, res) => {
    const data = await studentsService.listActivity(req.params.id!);
    res.json({ data });
  }),
);

studentCertsRouter.use(requireAuth, requireStaff);

studentCertsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const body = patchStudentCertSchema.parse(req.body);
    const row = await studentsService.patchStudentCert(
      req.params.id!,
      body,
      req.user!.id,
    );
    res.json(row);
  }),
);

studentCertsRouter.post(
  "/:id/issue",
  asyncHandler(async (req, res) => {
    const row = await studentsService.issueStudentCert(
      req.params.id!,
      req.user!.id,
    );
    res.json(row);
  }),
);

studentCertsRouter.post(
  "/:id/revoke",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const row = await studentsService.revokeStudentCert(
      req.params.id!,
      req.user!.id,
    );
    res.json(row);
  }),
);
