import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  /** Neon direct (non-pooler) URL — required by Prisma Migrate via schema directUrl */
  DATABASE_URL_UNPOOLED: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  WEBSITE_API_KEY: z.string().min(16),
  CORS_ORIGINS: z.string().min(1),
  VERIFY_RATE_LIMIT_IP_PER_MIN: z.coerce.number().int().positive().default(30),
  VERIFY_RATE_LIMIT_EMAIL_PER_HOUR: z.coerce.number().int().positive().default(5),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  /** Public website origin, used to build links in emails (reset password, invites). */
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  /** Where escalations (failed certificate verifications) are sent. Comma-separated. */
  ADMIN_NOTIFY_EMAIL: z.string().default("johnsond@tchrists.com,info@tchrists.com"),
  /**
   * Whether the API itself emails escalations. Off by default: the website
   * (Vercel) sends them instead, because the API's host blocks outgoing SMTP.
   * Set to "true" only if the website stops sending them, or both will arrive.
   */
  VERIFICATION_ESCALATION_EMAIL: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /** SMTP transport. When SMTP_HOST is empty, emails are logged instead of sent. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default("TchristsFoM <no-reply@tchrists.com>"),
  /**
   * Mail relay on the website (Vercel), e.g. https://www.tchrists.com/api/internal/mail.
   * When set with MAIL_RELAY_SECRET, every email goes through it instead of SMTP,
   * because Render blocks outgoing SMTP. MAIL_RELAY_SECRET must match the website's.
   */
  MAIL_RELAY_URL: z.string().url().optional(),
  MAIL_RELAY_SECRET: z.string().min(32).optional(),
  NEON_BRANCH: z.string().optional(),
  NEON_BRANCH_ID: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.flatten().fieldErrors;
    const message = `Invalid environment configuration: ${JSON.stringify(details)}`;
    console.error(message);
    throw new Error(message);
  }
  return parsed.data;
}

export const env = loadEnv();


export const corsOrigins = env.CORS_ORIGINS.split(",")
  .map((o) => o.trim())
  .filter(Boolean);
