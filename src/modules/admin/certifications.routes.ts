import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import {
  requireAdmin,
  requireAuth,
  requireStaff,
} from "../../middleware/auth.js";

export const certificationsRouter = Router();

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  defaultDuration: z.string().trim().min(1).max(80),
  active: z.boolean().optional().default(true),
});

const patchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  defaultDuration: z.string().trim().min(1).max(80).optional(),
  active: z.boolean().optional(),
});

certificationsRouter.use(requireAuth, requireStaff);

certificationsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const data = await prisma.certification.findMany({
      orderBy: { title: "asc" },
    });
    res.json({ data });
  }),
);

certificationsRouter.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = createSchema.parse(req.body);
    const existing = await prisma.certification.findUnique({
      where: { title: body.title },
    });
    if (existing) throw new AppError(409, "Certification title already exists");
    const row = await prisma.certification.create({
      data: {
        title: body.title,
        defaultDuration: body.defaultDuration,
        active: body.active,
      },
    });
    res.status(201).json(row);
  }),
);

certificationsRouter.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = patchSchema.parse(req.body);
    const existing = await prisma.certification.findUnique({
      where: { id: req.params.id! },
    });
    if (!existing) throw new AppError(404, "Certification not found");

    if (body.title && body.title !== existing.title) {
      const clash = await prisma.certification.findUnique({
        where: { title: body.title },
      });
      if (clash) throw new AppError(409, "Certification title already exists");
    }

    const row = await prisma.certification.update({
      where: { id: req.params.id! },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.defaultDuration !== undefined
          ? { defaultDuration: body.defaultDuration }
          : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
      },
    });
    res.json(row);
  }),
);
