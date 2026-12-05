import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireAdmin, requireAuth } from "../../middleware/auth.js";

export const termsRouter = Router();

termsRouter.use(requireAuth, requireAdmin);

const draftSchema = z.object({
  content: z.string().min(1),
  showOnCertificate: z.boolean().optional(),
  showOnVerification: z.boolean().optional(),
});

termsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const data = await prisma.termsVersion.findMany({
      orderBy: { version: "desc" },
    });
    res.json({ data });
  }),
);

termsRouter.get(
  "/current",
  asyncHandler(async (_req, res) => {
    const current = await prisma.termsVersion.findFirst({
      where: { status: "published", supersededAt: null },
      orderBy: { version: "desc" },
    });
    res.json({ data: current });
  }),
);

termsRouter.post(
  "/draft",
  asyncHandler(async (req, res) => {
    const body = draftSchema.parse(req.body);
    const latest = await prisma.termsVersion.findFirst({
      orderBy: { version: "desc" },
    });
    const version = (latest?.version ?? 0) + 1;
    const row = await prisma.termsVersion.create({
      data: {
        version,
        content: body.content,
        status: "draft",
        editor: req.user!.email,
        showOnCertificate: body.showOnCertificate ?? false,
        showOnVerification: body.showOnVerification ?? false,
      },
    });
    res.status(201).json(row);
  }),
);

termsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const body = draftSchema.partial().parse(req.body);
    const existing = await prisma.termsVersion.findUnique({
      where: { id: req.params.id! },
    });
    if (!existing) throw new AppError(404, "Terms version not found");
    if (existing.status !== "draft") {
      throw new AppError(409, "Only draft terms can be edited");
    }
    const row = await prisma.termsVersion.update({
      where: { id: existing.id },
      data: {
        ...(body.content !== undefined ? { content: body.content } : {}),
        ...(body.showOnCertificate !== undefined
          ? { showOnCertificate: body.showOnCertificate }
          : {}),
        ...(body.showOnVerification !== undefined
          ? { showOnVerification: body.showOnVerification }
          : {}),
        editor: req.user!.email,
      },
    });
    res.json(row);
  }),
);

termsRouter.post(
  "/:id/publish",
  asyncHandler(async (req, res) => {
    const existing = await prisma.termsVersion.findUnique({
      where: { id: req.params.id! },
    });
    if (!existing) throw new AppError(404, "Terms version not found");
    if (existing.status !== "draft") {
      throw new AppError(409, "Only draft terms can be published");
    }

    const row = await prisma.$transaction(async (tx) => {
      await tx.termsVersion.updateMany({
        where: { status: "published", supersededAt: null },
        data: { supersededAt: new Date() },
      });
      return tx.termsVersion.update({
        where: { id: existing.id },
        data: {
          status: "published",
          publishedAt: new Date(),
          editor: req.user!.email,
        },
      });
    });

    res.json(row);
  }),
);
