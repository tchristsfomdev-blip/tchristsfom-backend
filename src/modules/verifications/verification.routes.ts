import { Router } from "express";
import rateLimit from "express-rate-limit";
import { ZodError } from "zod";
import { env } from "../../config/env.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { safeEqual } from "../../lib/crypto.js";
import { prisma } from "../../lib/prisma.js";
import { verificationBodySchema } from "./verification.schemas.js";
import { verifyStudent } from "./verification.service.js";

export const verificationRouter = Router();

function requireWebsiteApiKey(
  req: import("express").Request,
  res: import("express").Response,
): boolean {
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  const key = header.slice(7);
  if (!safeEqual(key, env.WEBSITE_API_KEY)) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  return true;
}

const ipLimiter = rateLimit({
  windowMs: 60_000,
  max: env.VERIFY_RATE_LIMIT_IP_PER_MIN,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many verification requests" },
});

async function emailRateLimited(
  email: string,
): Promise<boolean> {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const count = await prisma.verificationEvent.count({
    where: {
      requesterEmail: email.toLowerCase(),
      createdAt: { gte: since },
    },
  });
  return count >= env.VERIFY_RATE_LIMIT_EMAIL_PER_HOUR;
}

verificationRouter.post(
  "/",
  ipLimiter,
  asyncHandler(async (req, res) => {
    if (!requireWebsiteApiKey(req, res)) return;

    let body;
    try {
      body = verificationBodySchema.parse(req.body);
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(400).json({
          error: "Validation failed",
          details: err.flatten(),
        });
        return;
      }
      throw err;
    }

    if (await emailRateLimited(body.requester.email)) {
      res.status(429).json({ error: "Too many verification requests" });
      return;
    }

    const result = await verifyStudent(body, req.ip ?? null);
    res.status(200).json(result);
  }),
);
