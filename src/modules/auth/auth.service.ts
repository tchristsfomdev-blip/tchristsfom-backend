import { prisma } from "../../lib/prisma.js";
import {
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
} from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import { refreshExpiresAt, signAccessToken } from "../../lib/jwt.js";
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
