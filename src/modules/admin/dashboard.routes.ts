import { Router } from "express";
import { asyncHandler } from "../../lib/async-handler.js";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireStaff } from "../../middleware/auth.js";

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth, requireStaff);

dashboardRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );

    const [
      students,
      certificatesIssued,
      pendingDraft,
      issuedThisMonth,
      recentStudents,
      recentCertificates,
    ] = await Promise.all([
      prisma.student.count({ where: { deletedAt: null } }),
      prisma.studentCertification.count({
        where: {
          deletedAt: null,
          status: { in: ["issued", "active"] },
        },
      }),
      prisma.studentCertification.count({
        where: {
          deletedAt: null,
          status: { in: ["pending", "draft"] },
        },
      }),
      prisma.studentCertification.count({
        where: {
          deletedAt: null,
          status: { in: ["issued", "active"] },
          issuedAt: { gte: monthStart },
        },
      }),
      prisma.student.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.studentCertification.findMany({
        where: {
          deletedAt: null,
          status: { in: ["issued", "active"] },
        },
        orderBy: { issuedAt: "desc" },
        take: 5,
        include: {
          student: { select: { id: true, name: true } },
          certification: { select: { title: true } },
        },
      }),
    ]);

    res.json({
      totals: {
        students,
        certificatesIssued,
        pendingDraft,
        issuedThisMonth,
      },
      recentStudents,
      recentCertificates,
    });
  }),
);
