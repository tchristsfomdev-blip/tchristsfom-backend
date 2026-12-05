import { describe, expect, it } from "vitest";
import {
  excelSerialToIso,
  parseFlexibleDate,
} from "../src/lib/dates.js";

describe("parseFlexibleDate", () => {
  it("parses YYYY-MM-DD", () => {
    expect(parseFlexibleDate("1990-05-15")).toBe("1990-05-15");
  });

  it("parses DD/MM/YYYY", () => {
    expect(parseFlexibleDate("15/05/1990")).toBe("1990-05-15");
  });

  it("parses Excel serial", () => {
    // 15 May 1990 ≈ serial 33008 in Excel 1900 system
    const iso = excelSerialToIso(33008);
    expect(iso).toBe("1990-05-15");
    expect(parseFlexibleDate(33008)).toBe("1990-05-15");
  });

  it("returns null for garbage", () => {
    expect(parseFlexibleDate("not-a-date")).toBeNull();
  });
});
