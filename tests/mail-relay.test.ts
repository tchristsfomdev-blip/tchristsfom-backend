import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RELAY_URL = "https://site.example/api/internal/mail";
const SECRET = "relay-secret-at-least-32-characters-long";

async function loadMailer() {
  vi.resetModules();
  return import("../src/lib/mailer.js");
}

describe("mailer via the website relay", () => {
  beforeEach(() => {
    process.env.MAIL_RELAY_URL = RELAY_URL;
    process.env.MAIL_RELAY_SECRET = SECRET;
  });

  afterEach(() => {
    delete process.env.MAIL_RELAY_URL;
    delete process.env.MAIL_RELAY_SECRET;
    vi.unstubAllGlobals();
  });

  it("posts the message to the relay with the secret, not over SMTP", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ sent: true }));
    vi.stubGlobal("fetch", fetchMock);
    const { sendMail, isMailConfigured } = await loadMailer();

    expect(isMailConfigured()).toBe(true);
    const result = await sendMail({
      to: "admin@example.com",
      subject: "Reset your TchristsFoM admin password",
      text: "link",
      html: "<p>link</p>",
    });

    expect(result).toEqual({ sent: true });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(RELAY_URL);
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${SECRET}` });
    expect(JSON.parse(init.body as string)).toMatchObject({
      to: "admin@example.com",
      subject: "Reset your TchristsFoM admin password",
      text: "link",
      html: "<p>link</p>",
    });
  });

  it("throws with the relay's error when the website refuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ error: "Unauthorized" }, { status: 401 })),
    );
    const { sendMail } = await loadMailer();

    await expect(
      sendMail({ to: "admin@example.com", subject: "Invite", text: "x" }),
    ).rejects.toThrow("Mail relay answered HTTP 401: Unauthorized");
  });

  it("does not use the relay when the secret is missing", async () => {
    delete process.env.MAIL_RELAY_SECRET;
    const { isRelayConfigured } = await loadMailer();
    expect(isRelayConfigured()).toBe(false);
  });
});
