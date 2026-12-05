import { z } from "zod";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD");

export const createStudentSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(180).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  studentId: z.string().trim().max(40).optional().nullable(),
  dateOfBirth: isoDate.optional().nullable(),
  certificationId: z.string().min(1),
  duration: z.string().trim().min(1).max(80),
  startDate: isoDate,
  completionDate: isoDate,
  rNr: z.enum(["R", "NR"]),
  remarks: z.string().trim().max(2000).optional().nullable(),
  cpdRef: z.string().max(500).optional().nullable(),
});

export const patchStudentSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  email: z.string().trim().email().max(180).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  studentId: z.string().trim().max(40).optional().nullable(),
  dateOfBirth: isoDate.optional().nullable(),
  status: z.enum(["active", "inactive"]).optional(),
});

export const bulkDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
});

export const createStudentCertSchema = z.object({
  certificationId: z.string().min(1),
  duration: z.string().trim().min(1).max(80),
  startDate: isoDate,
  completionDate: isoDate,
  rNr: z.enum(["R", "NR"]),
  remarks: z.string().trim().max(2000).optional().nullable(),
  cpdRef: z.string().max(500).optional().nullable(),
  certificateNo: z.string().max(600).optional().nullable(),
  status: z.enum(["pending", "draft"]).optional(),
});

export const patchStudentCertSchema = z
  .object({
    certificationId: z.string().min(1).optional(),
    duration: z.string().trim().min(1).max(80).optional(),
    startDate: isoDate.optional(),
    completionDate: isoDate.optional(),
    rNr: z.enum(["R", "NR"]).optional(),
    remarks: z.string().trim().max(2000).optional().nullable(),
    cpdRef: z.string().max(500).optional(),
    certificateNo: z.string().max(600).optional(),
    status: z.enum(["pending", "draft"]).optional(),
    // srNo is ignored / stripped
    srNo: z.unknown().optional(),
  })
  .transform(({ srNo: _srNo, ...rest }) => rest);

export const studentsQuerySchema = z.object({
  q: z.string().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  certificationId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z
    .enum(["createdAt", "name", "studentId", "updatedAt"])
    .default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
});
