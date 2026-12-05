import type { Prisma, PrismaClient } from "@prisma/client";

type Tx = Prisma.TransactionClient | PrismaClient;

/** Allocate next sr_no with row lock — concurrency-safe. */
export async function nextSrNo(tx: Tx): Promise<number> {
  await tx.$executeRaw`SELECT id FROM sr_no_sequence WHERE id = 1 FOR UPDATE`;
  const rows = await tx.$queryRaw<{ value: number }[]>`
    UPDATE sr_no_sequence SET value = value + 1 WHERE id = 1 RETURNING value
  `;
  const value = rows[0]?.value;
  if (value === undefined) {
    throw new Error("sr_no_sequence row missing");
  }
  return value;
}

/** Advance sequence so next nextSrNo() returns at least maxValue + 1. */
export async function advanceSrNoPast(tx: Tx, maxValue: number): Promise<void> {
  await tx.$executeRaw`SELECT id FROM sr_no_sequence WHERE id = 1 FOR UPDATE`;
  await tx.$executeRaw`
    UPDATE sr_no_sequence SET value = GREATEST(value, ${maxValue}) WHERE id = 1
  `;
}
