import { describe, expect, it } from "vitest";
import { normalizeKey, normalizeWhitespace } from "../src/lib/normalize.js";
import { safeEqual } from "../src/lib/crypto.js";

describe("normalize", () => {
  it("collapses whitespace", () => {
    expect(normalizeWhitespace("  Jane   Doe ")).toBe("Jane Doe");
  });

  it("normalizes keys case-insensitively", () => {
    expect(normalizeKey("  STU-001 ")).toBe("stu-001");
  });
});

describe("safeEqual", () => {
  it("compares equal strings", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
  });

  it("rejects unequal strings", () => {
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});
