import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import type { UserRole } from "@prisma/client";

export type AccessPayload = {
  sub: string;
  email: string;
  role: UserRole;
  type: "access";
};

const ACCESS_TTL = "15m";
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function signAccessToken(payload: Omit<AccessPayload, "type">): string {
  return jwt.sign({ ...payload, type: "access" }, env.JWT_ACCESS_SECRET, {
    expiresIn: ACCESS_TTL,
  });
}

export function verifyAccessToken(token: string): AccessPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessPayload;
  if (decoded.type !== "access") throw new Error("Invalid token type");
  return decoded;
}

export function refreshExpiresAt(from = new Date()): Date {
  return new Date(from.getTime() + REFRESH_TTL_MS);
}

export { REFRESH_TTL_MS };

/**
 * Password-reset tokens are signed, expire after an hour, and carry a
 * fingerprint of the current password hash, so they stop working once the
 * password changes (single use) without any database state.
 */
type ResetPayload = { sub: string; pf: string; type: "reset" };

const RESET_TTL = "1h";

export function signResetToken(userId: string, passwordFingerprint: string): string {
  return jwt.sign(
    { sub: userId, pf: passwordFingerprint, type: "reset" } satisfies ResetPayload,
    env.JWT_REFRESH_SECRET,
    { expiresIn: RESET_TTL },
  );
}

export function verifyResetToken(token: string): ResetPayload {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as ResetPayload;
  if (decoded.type !== "reset" || !decoded.sub || !decoded.pf) {
    throw new Error("Invalid token type");
  }
  return decoded;
}
