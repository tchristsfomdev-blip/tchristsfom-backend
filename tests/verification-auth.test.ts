import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "./app.js";

describe("POST /v1/verifications auth + validation", () => {
  const apiKey = process.env.WEBSITE_API_KEY!;

  it("rejects missing API key with 401", async () => {
    const res = await request(app).post("/v1/verifications").send({});
    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty("error");
  });

  it("rejects wrong API key with 401", async () => {
    const res = await request(app)
      .post("/v1/verifications")
      .set("Authorization", "Bearer wrong-key-xxxxxxxxxx")
      .send({});
    expect(res.status).toBe(401);
  });

  it("rejects invalid body with 400", async () => {
    const res = await request(app)
      .post("/v1/verifications")
      .set("Authorization", `Bearer ${apiKey}`)
      .send({
        requester: {
          name: "A",
          organisation: "B",
          email: "not-an-email",
          purpose: "employment",
        },
        student: {
          fullName: "X",
          studentId: "Y",
          dateOfBirth: "1990-01-01",
        },
        consent: true,
      });
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
  });

  it("rejects consent !== true with 400", async () => {
    const res = await request(app)
      .post("/v1/verifications")
      .set("Authorization", `Bearer ${apiKey}`)
      .send({
        requester: {
          name: "Alice",
          organisation: "Org",
          email: "alice@example.com",
          purpose: "employment",
        },
        student: {
          fullName: "Bob",
          studentId: "S1",
          dateOfBirth: "1990-01-01",
        },
        consent: false,
      });
    expect(res.status).toBe(400);
  });
});
