import { describe, expect, it } from "vitest";
import {
  canIssue,
  canRevoke,
  isIssuedLike,
} from "../src/lib/cert-status.js";

describe("cert status machine", () => {
  it("allows issue from pending, draft, active", () => {
    expect(canIssue("pending")).toBe(true);
    expect(canIssue("draft")).toBe(true);
    expect(canIssue("active")).toBe(true);
    expect(canIssue("issued")).toBe(false);
    expect(canIssue("revoked")).toBe(false);
  });

  it("allows revoke from issued and active", () => {
    expect(canRevoke("issued")).toBe(true);
    expect(canRevoke("active")).toBe(true);
    expect(canRevoke("pending")).toBe(false);
  });

  it("treats active as issued-like", () => {
    expect(isIssuedLike("active")).toBe(true);
    expect(isIssuedLike("issued")).toBe(true);
    expect(isIssuedLike("draft")).toBe(false);
  });
});
