import { Router } from "express";
import ExcelJS from "exceljs";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { listResponse, paginate } from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireStaff } from "../../middleware/auth.js";
import { IMPORT_HEADERS } from "./import.service.js";

export const registerRouter = Router();

const querySchema = z.object({
  q: z.string().optional(),
  status: z
    .enum(["pending", "draft", "issued", "revoked", "active"])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

registerRouter.use(requireAuth, requireStaff);

function mapRow(r: {
  cpdRef: string;
  rNr: string;
  srNo: number;
  duration: string;
  startDate: Date;
  completionDate: Date;
  certificateNo: string;
  remarks: string | null;
  status: string;
  student: { name: string };
  certification: { title: string };
}) {
  return {
    cpdRef: r.cpdRef,
    rNr: r.rNr,
    srNo: r.srNo,
    certification: r.certification.title,
    name: r.student.name,
    duration: r.duration,
    startDate: r.startDate.toISOString().slice(0, 10),
    completionDate: r.completionDate.toISOString().slice(0, 10),
    certificateNo: r.certificateNo,
    remarks: r.remarks,
    status: r.status,
  };
}

registerRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const query = querySchema.parse(req.query);
    const { skip, take } = paginate(query.page, query.pageSize);
    const where = {
      deletedAt: null as null,
      student: { deletedAt: null },
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { certificateNo: { contains: query.q, mode: "insensitive" as const } },
              { student: { name: { contains: query.q, mode: "insensitive" as const } } },
              {
                certification: {
                  title: { contains: query.q, mode: "insensitive" as const },
                },
              },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.studentCertification.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: {
          student: true,
          certification: true,
        },
      }),
      prisma.studentCertification.count({ where }),
    ]);

    res.json(
      listResponse(
        rows.map(mapRow),
        total,
        query.page,
        query.pageSize,
      ),
    );
  }),
);

registerRouter.get(
  "/export.xlsx",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.studentCertification.findMany({
      where: { deletedAt: null, student: { deletedAt: null } },
      orderBy: { srNo: "asc" },
      include: { student: true, certification: true },
    });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Register");
    sheet.addRow([...IMPORT_HEADERS]);

    for (const r of rows) {
      sheet.addRow([
        r.cpdRef,
        r.rNr,
        r.srNo,
        r.certification.title,
        r.student.name,
        r.duration,
        r.startDate.toISOString().slice(0, 10),
        r.completionDate.toISOString().slice(0, 10),
        r.certificateNo,
        r.remarks ?? "",
      ]);
    }

    const buffer = await wb.xlsx.writeBuffer();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="register-export.xlsx"',
    );
    res.send(Buffer.from(buffer));
  }),
);
