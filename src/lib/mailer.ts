import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { logger } from "./logger.js";

export type MailMessage = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
};

export type SendResult = { sent: boolean; logged?: boolean };

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return transporter;
}

/** True when emails go through the website's mail relay (see MAIL_RELAY_URL). */
export function isRelayConfigured(): boolean {
  return Boolean(env.MAIL_RELAY_URL && env.MAIL_RELAY_SECRET);
}

export function isMailConfigured(): boolean {
  return isRelayConfigured() || Boolean(env.SMTP_HOST);
}

const RELAY_TIMEOUT_MS = 20_000;

/** Posts the message to the website, which sends it through Zoho. */
async function sendViaRelay(message: MailMessage): Promise<SendResult> {
  const response = await fetch(env.MAIL_RELAY_URL!, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.MAIL_RELAY_SECRET}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      replyTo: message.replyTo,
    }),
    signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
  });
  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { error?: unknown };
      if (typeof body.error === "string") detail = `: ${body.error}`;
    } catch {
      // Body was not JSON.
    }
    throw new Error(`Mail relay answered HTTP ${response.status}${detail}`);
  }
  return { sent: true };
}

/** Admin addresses that receive escalations. */
export function adminRecipients(): string[] {
  return (env.ADMIN_NOTIFY_EMAIL ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Sends an email: through the website's mail relay when MAIL_RELAY_URL is
 * set, otherwise over SMTP. With neither configured, the message is written to the log
 * (development) and reported as not sent. Throws if the relay or the SMTP
 * provider rejects the message.
 */
export async function sendMail(message: MailMessage): Promise<SendResult> {
  if (isRelayConfigured()) return sendViaRelay(message);
  const transport = getTransporter();
  if (!transport) {
    if (env.NODE_ENV === "production") {
      // Never log bodies in production: they can hold reset links and personal data.
      logger.error(
        { mail: { to: message.to, subject: message.subject } },
        "SMTP not configured; email not sent",
      );
      return { sent: false };
    }
    logger.info(
      { mail: { to: message.to, subject: message.subject, text: message.text } },
      "SMTP not configured; email not sent",
    );
    return { sent: false, logged: true };
  }
  await transport.sendMail({
    from: env.MAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    replyTo: message.replyTo,
  });
  return { sent: true };
}

/** Fire-and-forget variant for background notifications. Never throws. */
export function sendMailInBackground(message: MailMessage, context: Record<string, unknown> = {}) {
  void sendMail(message).catch((err) => {
    logger.error({ err, ...context, subject: message.subject }, "Failed to send email");
  });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Renders label/value rows as a plain-text block and a simple HTML table. */
export function renderDetails(
  title: string,
  intro: string,
  rows: [string, string][],
): { text: string; html: string } {
  const text = [intro, "", ...rows.map(([k, v]) => `${k}: ${v || "-"}`)].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
<h2 style="font-size:18px;margin:0 0 12px">${escapeHtml(title)}</h2>
<p style="margin:0 0 16px">${escapeHtml(intro)}</p>
<table cellpadding="6" style="border-collapse:collapse">
${rows
  .map(
    ([k, v]) =>
      `<tr><td style="color:#555;border-bottom:1px solid #eee;white-space:nowrap">${escapeHtml(k)}</td><td style="border-bottom:1px solid #eee">${escapeHtml(v || "-")}</td></tr>`,
  )
  .join("\n")}
</table></div>`;
  return { text, html };
}
