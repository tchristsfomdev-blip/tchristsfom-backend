import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { randomToken, sha256 } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import { toLowerEmail } from "../../lib/normalize.js";
import { prisma } from "../../lib/prisma.js";
import { requireAdmin, requireAuth } from "../../middleware/auth.js";

export const usersRouter = Router();

usersRouter.use(requireAuth, requireAdmin);

const inviteSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email().max(180),
  role: z.enum(["admin", "staff"]),
});

usersRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const data = await prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });
    res.json({ data });
  }),
);

usersRouter.post(
  "/invite",
  asyncHandler(async (req, res) => {
    const body = inviteSchema.parse(req.body);
    const email = toLowerEmail(body.email);
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, "User with this email already exists");
    }

    const token = randomToken(32);
    const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const user = await prisma.user.create({
      data: {
        name: body.name,
        email,
        role: body.role,
        status: "invited",
        inviteTokenHash: sha256(token),
        inviteExpiresAt,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        inviteExpiresAt: true,
      },
    });

    // Return invite token once so admin can share the link (dev/ops).
    res.status(201).json({ user, inviteToken: token });
  }),
);

usersRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        name: z.string().trim().min(1).max(120).optional(),
        role: z.enum(["admin", "staff"]).optional(),
        status: z.enum(["active", "invited", "deactivated"]).optional(),
      })
      .parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { id: req.params.id! },
    });
    if (!existing) throw new AppError(404, "User not found");

    if (
      existing.id === req.user!.id &&
      body.status === "deactivated"
    ) {
      throw new AppError(400, "Cannot deactivate your own account");
    }

    const user = await prisma.user.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });

    if (body.status === "deactivated") {
      await prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    res.json(user);
  }),
);
