import { prisma } from "../../lib/prisma.js";
import {
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
} from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import { env } from "../../config/env.js";
import {
  refreshExpiresAt,
  signAccessToken,
  signResetToken,
  verifyResetToken,
} from "../../lib/jwt.js";
import { renderDetails, sendMailInBackground } from "../../lib/mailer.js";
import { toLowerEmail } from "../../lib/normalize.js";

const GENERIC_LOGIN_ERROR = "Invalid email or password";

function publicUser(user: {
  id: string;
  name: string;
  email: string;
  role: "admin" | "staff";
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

async function issueTokenPair(user: {
  id: string;
  name: string;
  email: string;
  role: "admin" | "staff";
}) {
  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
  });
  const refreshToken = randomToken(48);
  const tokenHash = sha256(refreshToken);
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: refreshExpiresAt(),
    },
  });
  return {
    accessToken,
    refreshToken,
    user: publicUser(user),
  };
}

export async function login(email: string, password: string) {
  const normalized = toLowerEmail(email);
  const user = await prisma.user.findUnique({ where: { email: normalized } });

  // Constant-ish path: always verify something
  const hash = user?.passwordHash ?? (await hashPassword("dummy-password-pad"));
  const ok = await verifyPassword(hash, password);

  if (!user || user.status !== "active" || !user.passwordHash || !ok) {
    throw new AppError(401, GENERIC_LOGIN_ERROR);
  }

  return issueTokenPair(user);
}

export async function refresh(refreshToken: string) {
  const tokenHash = sha256(refreshToken);
  const stored = await prisma.refreshToken.findFirst({
    where: { tokenHash, revokedAt: null },
    include: { user: true },
  });

  if (!stored || stored.expiresAt < new Date()) {
    throw new AppError(401, "Invalid refresh token");
  }
  if (stored.user.status !== "active") {
    throw new AppError(401, "Invalid refresh token");
  }

  // Rotate: revoke old
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  return issueTokenPair(stored.user);
}

export async function logout(userId: string, refreshToken?: string) {
  if (refreshToken) {
    const tokenHash = sha256(refreshToken);
    await prisma.refreshToken.updateMany({
      where: { userId, tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  } else {
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.passwordHash) {
    throw new AppError(400, "Password not set");
  }
  const ok = await verifyPassword(user.passwordHash, currentPassword);
  if (!ok) {
    throw new AppError(400, "Current password is incorrect");
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
}

export async function acceptInvite(token: string, password: string) {
  const tokenHash = sha256(token);
  const user = await prisma.user.findFirst({
    where: {
      inviteTokenHash: tokenHash,
      status: "invited",
    },
  });

  if (!user || !user.inviteExpiresAt || user.inviteExpiresAt < new Date()) {
    throw new AppError(400, "Invalid or expired invite");
  }

  const passwordHash = await hashPassword(password);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      status: "active",
      inviteTokenHash: null,
      inviteExpiresAt: null,
    },
  });

  return issueTokenPair(updated);
}

function passwordFingerprint(passwordHash: string): string {
  return sha256(passwordHash).slice(0, 24);
}

/**
 * Emails a reset link to an active user. Always resolves the same way so the
 * response does not reveal whether the email belongs to an account.
 */
export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({
    where: { email: toLowerEmail(email) },
  });
  if (!user || user.status !== "active" || !user.passwordHash) return;

  const token = signResetToken(user.id, passwordFingerprint(user.passwordHash));
  const link = `${env.APP_BASE_URL.replace(/\/$/, "")}/admin/reset-password?token=${encodeURIComponent(token)}`;
  const { text, html } = renderDetails(
    "Reset your TchristsFoM admin password",
    "Someone asked to reset the password for this admin account. Open the link below within 1 hour to choose a new password. If it wasn't you, ignore this email; your password stays the same.",
    [
      ["Account", user.email],
      ["Reset link", link],
    ],
  );
  sendMailInBackground(
    { to: user.email, subject: "Reset your TchristsFoM admin password", text, html },
    { userId: user.id },
  );
}

export async function resetPassword(token: string, password: string) {
  const invalid = () => new AppError(400, "This reset link is invalid or has expired");
  let payload;
  try {
    payload = verifyResetToken(token);
  } catch {
    throw invalid();
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (
    !user ||
    user.status !== "active" ||
    !user.passwordHash ||
    passwordFingerprint(user.passwordHash) !== payload.pf
  ) {
    throw invalid();
  }

  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
}
