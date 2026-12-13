import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(1).max(200),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
});

export const acceptInviteSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(10).max(200),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().max(180),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1).max(2000),
  password: z.string().min(10).max(200),
});
