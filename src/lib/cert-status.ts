import type { CertStatus } from "@prisma/client";
import { AppError } from "./errors.js";

/**
 * Status state machine:
 *   pending → draft → issued → revoked
 *   "active" is a legacy alias treated as issued-and-currently-valid.
 * Issue only from pending/draft/active; revoke only from issued (or active).
 */
export function canIssue(status: CertStatus): boolean {
  return status === "pending" || status === "draft" || status === "active";
}

export function canRevoke(status: CertStatus): boolean {
  return status === "issued" || status === "active";
}

export function assertCanIssue(status: CertStatus): void {
  if (!canIssue(status)) {
    throw new AppError(
      409,
      `Cannot issue certificate from status "${status}"`,
    );
  }
}

export function assertCanRevoke(status: CertStatus): void {
  if (!canRevoke(status)) {
    throw new AppError(
      409,
      `Cannot revoke certificate from status "${status}"`,
    );
  }
}

/** Treat active as issued for display / validity checks. */
export function isIssuedLike(status: CertStatus): boolean {
  return status === "issued" || status === "active";
}
