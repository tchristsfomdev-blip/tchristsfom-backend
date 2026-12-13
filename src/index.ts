import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { adminRecipients, isMailConfigured } from "./lib/mailer.js";
import { prisma } from "./lib/prisma.js";

/** Surfaces misconfiguration that would otherwise fail silently in production. */
function warnOnRiskyConfig() {
  if (env.NODE_ENV !== "production") return;
  if (!isMailConfigured()) {
    logger.error("SMTP_HOST is not set: password resets, invites and verification escalations will not be emailed");
  }
  if (adminRecipients().length === 0) {
    logger.error("ADMIN_NOTIFY_EMAIL is not set: failed certificate verifications will not be escalated");
  }
  if (!env.APP_BASE_URL.startsWith("https://")) {
    logger.error({ APP_BASE_URL: env.APP_BASE_URL }, "APP_BASE_URL should be the public https site URL; email links will be wrong");
  }
}

function main() {
  warnOnRiskyConfig();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV },
      "TchristsFoM API listening",
    );
  });

  async function shutdown(signal: string) {
    logger.info({ signal }, "Shutting down");
    server.close(async () => {
      try {
        await prisma.$disconnect();
        logger.info("Prisma disconnected");
        process.exit(0);
      } catch (err) {
        logger.error({ err }, "Error during shutdown");
        process.exit(1);
      }
    });

    setTimeout(() => {
      logger.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000).unref();
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

try {
  main();
} catch (err) {
  console.error(err);
  process.exit(1);
}
