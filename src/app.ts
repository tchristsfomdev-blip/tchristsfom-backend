import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

import { corsOrigins, env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { errorHandler } from "./middleware/error-handler.js";
import { requestId } from "./middleware/request-id.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { certificatesRouter } from "./modules/admin/certificates.routes.js";
import { certificationsRouter } from "./modules/admin/certifications.routes.js";
import { dashboardRouter } from "./modules/admin/dashboard.routes.js";
import { registerRouter } from "./modules/admin/register.routes.js";
import { settingsRouter } from "./modules/admin/settings.routes.js";
import {
  studentCertsRouter,
  studentsRouter,
} from "./modules/admin/students.routes.js";
import { termsRouter } from "./modules/admin/terms.routes.js";
import { usersRouter } from "./modules/admin/users.routes.js";
import { verificationRouter } from "./modules/verifications/verification.routes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).id,
      customProps: (req) => ({ requestId: (req as express.Request).id }),
    }),
  );

  app.use(
    helmet({
      hsts: env.NODE_ENV === "production" ? undefined : false,
    }),
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true); // non-browser / same-origin
        if (corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    }),
  );


  app.use(express.json({ limit: "1mb" }));

  // HTTPS-only in production (Render terminates TLS; check x-forwarded-proto)
  if (env.NODE_ENV === "production") {
    app.use((req, res, next) => {
      if (req.secure || req.header("x-forwarded-proto") === "https") {
        return next();
      }
      return res.status(403).json({ error: "HTTPS required" });
    });
  }

  const globalLimiter = rateLimit({
    windowMs: 60_000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests" },
  });
  app.use(globalLimiter);

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/v1/auth", authRouter);
  app.use("/v1/verifications", verificationRouter);
  app.use("/v1/admin/dashboard", dashboardRouter);
  app.use("/v1/admin/students", studentsRouter);
  app.use("/v1/admin/student-certifications", studentCertsRouter);
  app.use("/v1/admin/certifications", certificationsRouter);
  app.use("/v1/admin/register", registerRouter);
  app.use("/v1/admin/certificates", certificatesRouter);
  app.use("/v1/admin/terms", termsRouter);
  app.use("/v1/admin/settings", settingsRouter);
  app.use("/v1/admin/users", usersRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(errorHandler);

  return app;
}
