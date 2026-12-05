import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../../config/env.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { requireAuth } from "../../middleware/auth.js";
import { toLowerEmail } from "../../lib/normalize.js";
import {
  acceptInviteSchema,
  changePasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
} from "./auth.schemas.js";
import * as authService from "./auth.service.js";

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
  max: env.LOGIN_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  keyGenerator: (req) => {
    const email =
      typeof req.body?.email === "string"
        ? toLowerEmail(req.body.email)
        : "unknown";
    return `${req.ip ?? "unknown"}:${email}`;
  },
  message: { error: "Too many login attempts" },
});

authRouter.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const result = await authService.login(body.email, body.password);
    res.json(result);
  }),
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const body = refreshSchema.parse(req.body);
    const result = await authService.refresh(body.refreshToken);
    res.json(result);
  }),
);

authRouter.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = logoutSchema.parse(req.body ?? {});
    await authService.logout(req.user!.id, body.refreshToken);
    res.json({ ok: true });
  }),
);

authRouter.post(
  "/change-password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = changePasswordSchema.parse(req.body);
    await authService.changePassword(
      req.user!.id,
      body.currentPassword,
      body.newPassword,
    );
    res.json({ ok: true });
  }),
);

authRouter.post(
  "/accept-invite",
  asyncHandler(async (req, res) => {
    const body = acceptInviteSchema.parse(req.body);
    const result = await authService.acceptInvite(body.token, body.password);
    res.json(result);
  }),
);
