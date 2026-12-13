import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "./app.js";

describe("password reset routes", () => {
  it("validates the forgot-password body", async () => {
    const res = await request(app).post("/v1/auth/forgot-password").send({ email: "nope" });
    expect(res.status).toBe(400);
  });

  it("rejects a bad reset token with 400", async () => {
    const res = await request(app)
      .post("/v1/auth/reset-password")
      .send({ token: "not-a-token", password: "long-enough-password" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid or has expired/i);
  });
});
