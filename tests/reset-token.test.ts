import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { signAccessToken, signResetToken, verifyResetToken } from "../src/lib/jwt.js";

describe("password reset tokens", () => {
  it("round-trips user id and password fingerprint", () => {
    const token = signResetToken("user_1", "fp_abc");
    expect(verifyResetToken(token)).toMatchObject({ sub: "user_1", pf: "fp_abc", type: "reset" });
  });

  it("rejects access tokens used as reset tokens", () => {
    const access = signAccessToken({ sub: "user_1", email: "a@b.co", role: "admin" });
    expect(() => verifyResetToken(access)).toThrow();
  });

  it("rejects expired tokens", () => {
    const expired = jwt.sign(
      { sub: "user_1", pf: "fp", type: "reset", exp: Math.floor(Date.now() / 1000) - 10 },
      process.env.JWT_REFRESH_SECRET!,
    );
    expect(() => verifyResetToken(expired)).toThrow();
  });
});
