/**
 * Pure certificate number builder.
 * certificate_no = cpd_ref + r_nr + sr_no  (plain concatenation, no separators)
 */
export function buildCertificateNumber(
  cpdRef: string,
  rNr: "R" | "NR",
  srNo: number,
): string {
  return `${cpdRef}${rNr}${srNo}`;
}
