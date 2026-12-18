/**
 * Server-side certificate PDF. Mirrors the admin preview
 * (tchrists-foM/src/admin/components/CertificatePreview.tsx + .admin-cert CSS):
 * A4 portrait, header banner, faint watermark, centred body, three signature
 * blocks and the partner-logo footer. Generated here so the download does not
 * depend on each browser's print engine.
 */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";

export type CertificatePdfInput = {
  studentName: string;
  certification: string;
  duration: string;
  completionDate: string; // YYYY-MM-DD
  certificateNo: string;
  /** The student's own ID (Student.studentId), shown beside the certificate number. */
  studentId?: string | null;
  cpdRef: string;
  signatories: {
    authorised: string;
    academic: string;
    accreditation: string;
  };
  /** Stamp shown across the page when the record is not a valid issued certificate. */
  stamp?: "draft" | "revoked" | null;
};

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));

/** Works from src/ (tsx) and dist/ (compiled): walk up to the package root. */
function findAssetsDir(): string {
  let dir = here;
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, "assets", "certificate");
    if (existsSync(candidate)) return candidate;
    dir = resolve(dir, "..");
  }
  throw new Error("Certificate assets folder not found (assets/certificate)");
}

const ASSETS = findAssetsDir();
const asset = (name: string) => join(ASSETS, name);
const font = (pkg: string, file: string) =>
  join(dirname(require.resolve(`${pkg}/package.json`)), "files", file);

const FONTS = {
  display: font("@fontsource/fraunces", "fraunces-latin-700-normal.woff"),
  body: font("@fontsource/manrope", "manrope-latin-400-normal.woff"),
  bodyBold: font("@fontsource/manrope", "manrope-latin-700-normal.woff"),
  italic: font("@fontsource/fraunces", "fraunces-latin-400-italic.woff"),
};

const NAVY = "#112a4f";
const GOLD = "#ae892f";
const MUTED = "#555d69";
const RULE = "#9aa3b2";

const MM = 72 / 25.4;
const mm = (value: number) => value * MM;
const PAGE_W = mm(210);
const PAGE_H = mm(297);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** dd-Mon-yy, same as formatCertificateDate in the admin UI. */
export function formatCertificateDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return "";
  const [, y, m, d] = match;
  return `${d}-${MONTHS[Number(m) - 1]}-${y!.slice(-2)}`;
}

/**
 * Lines under each signature, as on the approved certificate (Sample Final.pdf).
 * The last line of each column is printed bold. Org settings override the
 * first two columns when set (one value per line).
 */
export const SIGNATURE_LINES = {
  authorised: [
    "TchristsFoM International Consultants Pvt Ltd.",
    "Model Wellness & Leadership Academy",
    "RABGA: IND/82525/JD-aplcert",
  ],
  academic: [
    "RA British Global Academy- TchristsFoM",
    "International Consultants Consortium",
    "UKLRS:155425",
  ],
  accreditation: ["RABGA: ind/82525/jd-aplcert", "UKLRS:155425", "UKRLP:10081887"],
};

function splitOrgLines(value: string, fallback: string[]): string[] {
  const text = value.trim();
  if (!text) return fallback;
  const parts = text
    .split(/\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  return (parts.length ? parts : fallback).slice(0, 4);
}

/** Signature-column line: the last line is bold and a little larger. */
function lineStyle(last: boolean, width: number) {
  return last
    ? { font: "bodyBold", size: 7.5, width }
    : { font: "body", size: 6, width };
}

/** Draws centred text that wraps within `width`; returns the y after it. */
function centered(
  doc: PDFKit.PDFDocument,
  text: string,
  y: number,
  opts: { font: string; size: number; color: string; x?: number; width?: number; spacing?: number; lineGap?: number },
): number {
  const x = opts.x ?? mm(10);
  const width = opts.width ?? PAGE_W - mm(20);
  doc
    .font(opts.font)
    .fontSize(opts.size)
    .fillColor(opts.color)
    .text(text, x, y, {
      width,
      align: "center",
      characterSpacing: opts.spacing ?? 0,
      lineGap: opts.lineGap ?? 0,
    });
  return doc.y;
}

/** Text height for the same options, without drawing. */
function heightOf(
  doc: PDFKit.PDFDocument,
  text: string,
  opts: { font: string; size: number; width: number; spacing?: number; lineGap?: number },
): number {
  doc.font(opts.font).fontSize(opts.size);
  return doc.heightOfString(text, {
    width: opts.width,
    characterSpacing: opts.spacing ?? 0,
    lineGap: opts.lineGap ?? 0,
  });
}

export async function generateCertificatePdf(input: CertificatePdfInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: 0,
    autoFirstPage: true,
    info: {
      Title: `Certificate ${input.certificateNo}`.trim(),
      Author: "TchristsFoM International Consultants",
      Subject: `${input.certification} — ${input.studentName}`,
    },
  });

  doc.registerFont("display", FONTS.display);
  doc.registerFont("body", FONTS.body);
  doc.registerFont("bodyBold", FONTS.bodyBold);
  doc.registerFont("italic", FONTS.italic);

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolveDone, reject) => {
    doc.on("end", () => resolveDone(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  // Watermark: 130mm wide, centred at 46% of the page height, 10% opacity.
  const wm = mm(130);
  doc.save();
  doc.opacity(0.1);
  doc.image(asset("watermark.jpg"), (PAGE_W - wm) / 2, PAGE_H * 0.46 - wm / 2, { width: wm });
  doc.restore();

  // Header banner, full width (2046×682 px).
  const headerH = PAGE_W * (682 / 2046);
  doc.image(asset("header-banner.png"), 0, 0, { width: PAGE_W });

  // ----- Body -----
  let y = headerH + mm(9);
  const gap = mm(1.6);

  y = centered(doc, "CERTIFICATE OF ACHIEVEMENT", y, {
    font: "display", size: 20, color: NAVY, spacing: 0.8,
  });
  y += gap + mm(1.5);
  y = centered(doc, "CONTINUING PROFESSIONAL DEVELOPMENT  |  CPD", y, {
    font: "display", size: 11.5, color: GOLD, spacing: 0.7,
  });
  y += gap + mm(4) + mm(1.2);
  y = centered(doc, "This is proudly presented to", y, {
    font: "italic", size: 11.5, color: MUTED,
  });
  y += gap + mm(1.2) + mm(2);
  y = centered(doc, (input.studentName || "STUDENT NAME").toUpperCase(), y, {
    font: "display", size: 23, color: NAVY, spacing: 0.7,
  });
  y += gap + mm(3) + mm(1.2);
  y = centered(doc, "for successfully completing the professional training programme", y, {
    font: "body", size: 11.5, color: MUTED,
  });
  y += gap + mm(1.2) + mm(2);
  y = centered(doc, (input.certification || "CERTIFICATION NAME").toUpperCase(), y, {
    font: "bodyBold", size: 13.5, color: GOLD, spacing: 0.4, x: mm(15), width: PAGE_W - mm(30),
  });
  y += gap + mm(2) + mm(1.2);
  y = centered(
    doc,
    "having fulfilled the prescribed learning, assessment and practical requirements.",
    y,
    { font: "body", size: 11.5, color: MUTED, x: mm(20), width: PAGE_W - mm(40), lineGap: 2 },
  );
  y += gap + mm(1.2) + mm(4);

  // "Programme Duration: X | Completion Date: Y" with the values in bold navy.
  const meta: [string, string][] = [
    ["Programme Duration: ", input.duration.trim() || "—"],
    ["     |     Completion Date: ", formatCertificateDate(input.completionDate) || "—"],
  ];
  doc.fontSize(11);
  const metaWidth = meta.reduce(
    (sum, [label, value]) =>
      sum + doc.font("body").widthOfString(label) + doc.font("bodyBold").widthOfString(value),
    0,
  );
  let x = (PAGE_W - metaWidth) / 2;
  for (const [label, value] of meta) {
    doc.font("body").fillColor(MUTED).text(label, x, y, { lineBreak: false });
    x += doc.widthOfString(label);
    doc.font("bodyBold").fillColor(NAVY).text(value, x, y, { lineBreak: false });
    x += doc.widthOfString(value);
  }
  y += doc.currentLineHeight(true) + mm(1.5);

  // "Student ID: X  /  Certificate No.: Y" centred in a thin lined box
  // (as on the approved certificate format).
  const idParts: [string, string][] = [
    ["Student ID: ", input.studentId?.trim() || "—"],
    ["     /     Certificate No.: ", input.certificateNo.trim() || "—"],
  ];
  const boxPadX = mm(3);
  const boxMaxW = PAGE_W - mm(40);
  // Shrink the text (not below 8pt) if a long certificate number would overflow the box.
  let idSize = 11;
  const idWidth = () => {
    doc.fontSize(idSize);
    return idParts.reduce(
      (sum, [label, value]) =>
        sum + doc.font("body").widthOfString(label) + doc.font("bodyBold").widthOfString(value),
      0,
    );
  };
  let certWidth = idWidth();
  while (certWidth + boxPadX * 2 > boxMaxW && idSize > 8) {
    idSize -= 0.5;
    certWidth = idWidth();
  }
  const boxW = Math.min(boxMaxW, Math.max(mm(77), certWidth + boxPadX * 2));
  const boxH = mm(7.5);
  const boxX = (PAGE_W - boxW) / 2;
  const boxTop = y + mm(2.5);
  doc.rect(boxX, boxTop, boxW, boxH).lineWidth(0.4).strokeColor("#8a909a").stroke();
  const textY = boxTop + (boxH - doc.font("body").fontSize(idSize).currentLineHeight()) / 2 + 0.5;
  x = boxX + Math.max(boxPadX, (boxW - certWidth) / 2);
  for (const [label, value] of idParts) {
    doc.font("body").fontSize(idSize).fillColor(MUTED).text(label, x, textY, { lineBreak: false });
    x += doc.widthOfString(label);
    doc.font("bodyBold").fillColor(NAVY).text(value, x, textY, { lineBreak: false });
    x += doc.widthOfString(value);
  }

  // ----- Bottom: footer logos, then signatures above them -----
  const footerW = PAGE_W - mm(20) - mm(5);
  const footerH = footerW * (260 / 1445);
  const footerTop = PAGE_H - mm(9) - mm(2) - footerH;
  doc.image(asset("footer-partners.png"), (PAGE_W - footerW) / 2, footerTop, { width: footerW });

  const signsW = PAGE_W - mm(20) - mm(8);
  const colGap = mm(4);
  const colW = (signsW - colGap * 2) / 3;
  const signsLeft = mm(10) + mm(4);

  const columns = [
    {
      image: "sign-authorised.png",
      title: "AUTHORISED SIGNATORY",
      lines: splitOrgLines(input.signatories.authorised, SIGNATURE_LINES.authorised),
    },
    {
      image: "sign-academic.png",
      title: "ACADEMIC / PROGRAMME HEAD",
      lines: splitOrgLines(input.signatories.academic, SIGNATURE_LINES.academic),
    },
    {
      image: "sign-accreditation.png",
      title: "CPD / ACCREDITATION REFERENCE",
      // Fixed, as on the approved certificate; not editable per certificate.
      lines: SIGNATURE_LINES.accreditation,
    },
  ];

  const textW = colW - mm(2);
  const colHeight = (col: (typeof columns)[number]) =>
    mm(14) + mm(0.6) + mm(0.3) + mm(0.6) +
    heightOf(doc, col.title, { font: "bodyBold", size: 6.5, width: textW, spacing: 0.2 }) +
    col.lines.reduce(
      (sum, line, i) =>
        sum +
        mm(0.6) +
        heightOf(doc, line, lineStyle(i === col.lines.length - 1, textW)),
      0,
    );
  const signsH = Math.max(...columns.map(colHeight));
  const signsTop = footerTop - mm(4) - mm(3) - signsH;

  columns.forEach((col, index) => {
    const left = signsLeft + index * (colW + colGap);
    // Signature image: fit in 38mm × 14mm, bottom-aligned.
    const maxW = mm(38);
    const maxH = mm(14);
    const ratio = 720 / 220;
    const imgW = Math.min(maxW, maxH * ratio, colW);
    const imgH = imgW / ratio;
    doc.image(asset(col.image), left + (colW - imgW) / 2, signsTop + maxH - imgH, { width: imgW });

    let cy = signsTop + maxH + mm(0.6);
    const lineW = colW * 0.9;
    doc
      .moveTo(left + (colW - lineW) / 2, cy)
      .lineTo(left + (colW + lineW) / 2, cy)
      .lineWidth(mm(0.3))
      .strokeColor(RULE)
      .stroke();
    cy += mm(0.3) + mm(0.6);

    doc.font("bodyBold").fontSize(6.5).fillColor(NAVY)
      .text(col.title, left + mm(1), cy, { width: textW, align: "center", characterSpacing: 0.2 });
    cy = doc.y;
    col.lines.forEach((line, i) => {
      const last = i === col.lines.length - 1;
      const style = lineStyle(last, textW);
      cy += mm(last ? 0.9 : 0.4);
      doc.font(style.font).fontSize(style.size).fillColor(last ? NAVY : MUTED)
        .text(line, left + mm(1), cy, { width: textW, align: "center" });
      cy = doc.y;
    });
  });

  // Status stamp for anything that is not a currently valid certificate.
  if (input.stamp) {
    const label = input.stamp === "revoked" ? "REVOKED" : "DRAFT – NOT ISSUED";
    doc.save();
    doc.rotate(-35, { origin: [PAGE_W / 2, PAGE_H / 2] });
    doc.opacity(0.18);
    doc.font("display").fontSize(input.stamp === "revoked" ? 96 : 60).fillColor("#c0392b");
    const w = doc.widthOfString(label);
    doc.text(label, PAGE_W / 2 - w / 2, PAGE_H / 2 - 40, { lineBreak: false });
    doc.restore();
  }

  doc.end();
  return done;
}
