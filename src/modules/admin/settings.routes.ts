import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { prisma } from "../../lib/prisma.js";
import { requireAdmin, requireAuth } from "../../middleware/auth.js";

export const settingsRouter = Router();

settingsRouter.use(requireAuth, requireAdmin);

const patchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  logoUrl: z.string().url().max(1000).optional().nullable(),
  defaultCpdRef: z.string().max(500).optional(),
  certificateNumberHint: z.string().max(500).optional().nullable(),
  signatoryAuthorised: z.string().max(200).optional(),
  signatoryAcademic: z.string().max(200).optional(),
  signatoryAccreditation: z.string().max(200).optional(),
});

settingsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    let settings = await prisma.orgSettings.findUnique({ where: { id: 1 } });
    if (!settings) {
      settings = await prisma.orgSettings.create({
        data: { id: 1 },
      });
    }
    res.json(settings);
  }),
);

settingsRouter.patch(
  "/",
  asyncHandler(async (req, res) => {
    const body = patchSchema.parse(req.body);
    const settings = await prisma.orgSettings.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        name: body.name ?? "Tchrists FoM",
        logoUrl: body.logoUrl ?? null,
        defaultCpdRef: body.defaultCpdRef ?? "",
        certificateNumberHint: body.certificateNumberHint ?? null,
        signatoryAuthorised: body.signatoryAuthorised ?? "",
        signatoryAcademic: body.signatoryAcademic ?? "",
        signatoryAccreditation: body.signatoryAccreditation ?? "",
      },
      update: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl } : {}),
        ...(body.defaultCpdRef !== undefined
          ? { defaultCpdRef: body.defaultCpdRef }
          : {}),
        ...(body.certificateNumberHint !== undefined
          ? { certificateNumberHint: body.certificateNumberHint }
          : {}),
        ...(body.signatoryAuthorised !== undefined
          ? { signatoryAuthorised: body.signatoryAuthorised }
          : {}),
        ...(body.signatoryAcademic !== undefined
          ? { signatoryAcademic: body.signatoryAcademic }
          : {}),
        ...(body.signatoryAccreditation !== undefined
          ? { signatoryAccreditation: body.signatoryAccreditation }
          : {}),
      },
    });
    res.json(settings);
  }),
);
