/**
 * Deletes verification_events older than 24 months.
 * Schedule on Render as a Cron Job:
 *   npm run retention:purge
 * Recommended schedule: monthly (e.g. 0 3 1 * *)
 */
import { prisma } from "../lib/prisma.js";
import { logger } from "../lib/logger.js";

async function main() {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 24);

  const result = await prisma.verificationEvent.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });

  logger.info(
    { deleted: result.count, cutoff: cutoff.toISOString() },
    "verification_events retention purge complete",
  );
}

main()
  .catch((err) => {
    logger.error({ err }, "retention purge failed");
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
