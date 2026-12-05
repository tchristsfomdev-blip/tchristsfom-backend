import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { verifyAccessToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import { asyncHandler } from "../lib/async-handler.js";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: UserRole;
        name: string;
      };
    }
  }
}

export const requireAuth = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header("authorization");
    if (!header?.startsWith("Bearer ")) {
      throw new AppError(401, "Unauthorized");
    }
    const token = header.slice(7);
    try {
      const payload = verifyAccessToken(token);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || user.status !== "active") {
        throw new AppError(401, "Unauthorized");
      }
      req.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
      };
      next();
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(401, "Unauthorized");
    }
  },
);

/** admin satisfies staff. */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError(401, "Unauthorized"));
      return;
    }
    const { role } = req.user;
    const allowed =
      roles.includes(role) ||
      (role === "admin" && roles.includes("staff"));
    if (!allowed) {
      next(new AppError(403, "Forbidden"));
      return;
    }
    next();
  };
}

export const requireAdmin = requireRole("admin");
export const requireStaff = requireRole("staff");
