import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";

export async function logActivity(
  tx: Prisma.TransactionClient | typeof prisma,
  params: {
    studentId: string;
    label: string;
    detail: string;
    actorUserId?: string | null;
  },
) {
  await tx.activityEvent.create({
    data: {
      studentId: params.studentId,
      label: params.label,
      detail: params.detail,
      actorUserId: params.actorUserId ?? null,
    },
  });
}
