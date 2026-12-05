import { describe, expect, it } from "vitest";
import { buildCertificateNumber } from "../src/lib/certificate-number.js";

describe("buildCertificateNumber", () => {
  it("concatenates cpdRef + rNr + srNo with no separators", () => {
    const cpd =
      "RABGA: ind/82525/jd-aplcert /UKLRS:155425/UKRLP:10081887";
    expect(buildCertificateNumber(cpd, "NR", 2)).toBe(`${cpd}NR2`);
  });

  it("preserves spaces in cpdRef", () => {
    expect(buildCertificateNumber("A B", "R", 10)).toBe("A BR10");
  });

  it("works with empty cpdRef", () => {
    expect(buildCertificateNumber("", "R", 1)).toBe("R1");
  });
});
