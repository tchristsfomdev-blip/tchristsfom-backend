import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../../config/env.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { requireAuth } from "../../middleware/auth.js";
import { toLowerEmail } from "../../lib/normalize.js";
import {
  acceptInviteSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  resetPasswordSchema,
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

const passwordResetLimiter = rateLimit({
  windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  keyGenerator: (req) => req.ip ?? "unknown",
  message: { error: "Too many password reset requests" },
});

authRouter.post(
  "/forgot-password",
  passwordResetLimiter,
  asyncHandler(async (req, res) => {
    const body = forgotPasswordSchema.parse(req.body);
    await authService.requestPasswordReset(body.email);
    // Same answer whether or not the account exists.
    res.json({ ok: true });
  }),
);

authRouter.post(
  "/reset-password",
  passwordResetLimiter,
  asyncHandler(async (req, res) => {
    const body = resetPasswordSchema.parse(req.body);
    await authService.resetPassword(body.token, body.password);
    res.json({ ok: true });
  }),
);
