import { parse as csvParse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { buildCertificateNumber } from "../../lib/certificate-number.js";
import { parseFlexibleDate } from "../../lib/dates.js";
import { AppError } from "../../lib/errors.js";
import { normalizeKey, normalizeWhitespace } from "../../lib/normalize.js";
import { prisma } from "../../lib/prisma.js";
import { advanceSrNoPast, nextSrNo } from "../../lib/sequence.js";
import { logActivity } from "./activity.js";

export const IMPORT_HEADERS = [
  "CPD REF",
  "R / NR",
  "Srno",
  "Certification",
  "Name",
  "Duration",
  "Start Date",
  "Completion Date",
  "Certificate Number",
  "Remarks",
] as const;

export type ImportRow = {
  cpdRef: string;
  rNr: string;
  srNo: string;
  certification: string;
  name: string;
  duration: string;
  startDate: string;
  completionDate: string;
  certificateNo: string;
  remarks: string;
  /** 1-based spreadsheet row including header */
  sheetRow: number;
};

export type ImportError = { row: number; messages: string[] };

function cellStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

function headerMap(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  headers.forEach((h, i) => {
    map[normalizeKey(h)] = i;
  });
  return map;
}

function pick(map: Record<string, number>, row: unknown[], key: string): string {
  const idx = map[normalizeKey(key)];
  if (idx === undefined) return "";
  return cellStr(row[idx]);
}

function isBlankRow(r: ImportRow): boolean {
  return (
    !r.name &&
    !r.certification &&
    !r.duration &&
    !r.startDate &&
    !r.completionDate &&
    !r.certificateNo &&
    !r.cpdRef &&
    !r.rNr &&
    !r.srNo
  );
}

export function rowsFromMatrix(
  matrix: unknown[][],
  hasHeader = true,
): ImportRow[] {
  if (!matrix.length) return [];
  const headerRow = hasHeader
    ? (matrix[0] as unknown[]).map((c) => cellStr(c))
    : [...IMPORT_HEADERS];
  const dataStart = hasHeader ? 1 : 0;
  const map = headerMap(headerRow);

  const required = IMPORT_HEADERS.map((h) => normalizeKey(h));
  for (const h of required) {
    if (map[h] === undefined) {
      throw new AppError(400, `Missing required column: ${h}`, { columns: headerRow });
    }
  }

  const out: ImportRow[] = [];
  for (let i = dataStart; i < matrix.length; i++) {
    const row = matrix[i] as unknown[];
    const sheetRow = i + 1; // 1-based incl. header
    out.push({
      cpdRef: pick(map, row, "CPD REF"),
      rNr: pick(map, row, "R / NR"),
      srNo: pick(map, row, "Srno"),
      certification: pick(map, row, "Certification"),
      name: pick(map, row, "Name"),
      duration: pick(map, row, "Duration"),
      startDate: pick(map, row, "Start Date"),
      completionDate: pick(map, row, "Completion Date"),
      certificateNo: pick(map, row, "Certificate Number"),
      remarks: pick(map, row, "Remarks"),
      sheetRow,
    });
  }
  return out;
}

export async function parseUploadBuffer(
  buffer: Buffer,
  filename: string,
): Promise<ImportRow[]> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv")) {
    const records = csvParse(buffer, {
      relax_column_count: true,
      skip_empty_lines: false,
      bom: true,
    }) as unknown[][];
    return rowsFromMatrix(records, true);
  }
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const wb = new ExcelJS.Workbook();
    // exceljs typings expect ArrayBuffer-like
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    const sheet = wb.worksheets[0];
    if (!sheet) throw new AppError(400, "Workbook has no sheets");
    const matrix: unknown[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      const values = row.values as unknown[];
      // exceljs is 1-indexed
      matrix.push(values.slice(1));
    });
    return rowsFromMatrix(matrix, true);
  }
  throw new AppError(400, "Unsupported file type; use .xlsx or .csv");
}

type ValidatedRow = {
  sheetRow: number;
  name: string;
  certificationId: string;
  duration: string;
  startDate: string;
  completionDate: string;
  rNr: "R" | "NR";
  cpdRef: string;
  remarks: string | null;
  srNo: number | null;
  certificateNo: string | null;
};

async function validateRows(
  rows: ImportRow[],
): Promise<{ valid: ValidatedRow[]; errors: ImportError[] }> {
  const programmes = await prisma.certification.findMany({
    where: { active: true },
  });
  const progByTitle = new Map(
    programmes.map((p) => [normalizeKey(p.title), p]),
  );
  const settings = await prisma.orgSettings.findUnique({ where: { id: 1 } });
  const defaultCpd = settings?.defaultCpdRef ?? "";

  const errors: ImportError[] = [];
  const valid: ValidatedRow[] = [];
  const seenCertNos = new Set<string>();
  const seenSrNos = new Set<number>();

  for (const r of rows) {
    if (isBlankRow(r)) continue;
    const messages: string[] = [];

    if (!r.name) messages.push("Name is required");
    if (!r.certification) messages.push("Certification is required");
    if (!r.duration) messages.push("Duration is required");

    const start = parseFlexibleDate(r.startDate);
    if (!start) messages.push("Start Date is invalid");
    const completion = parseFlexibleDate(r.completionDate);
    if (!completion) messages.push("Completion Date is invalid");

    const rNrRaw = r.rNr.toUpperCase();
    if (rNrRaw !== "R" && rNrRaw !== "NR") {
      messages.push("R / NR must be R or NR");
    }

    const prog = r.certification
      ? progByTitle.get(normalizeKey(r.certification))
      : undefined;
    if (r.certification && !prog) {
      messages.push(`Unknown certification: ${r.certification}`);
    }

    let srNo: number | null = null;
    if (r.srNo !== "") {
      const n = Number(r.srNo);
      if (!Number.isInteger(n) || n < 1) {
        messages.push("Srno must be a positive integer");
      } else if (seenSrNos.has(n)) {
        messages.push(`Duplicate Srno in file: ${n}`);
      } else {
        srNo = n;
        seenSrNos.add(n);
      }
    }

    let certificateNo = r.certificateNo || null;
    if (certificateNo) {
      if (seenCertNos.has(certificateNo)) {
        messages.push(`Duplicate Certificate Number in file: ${certificateNo}`);
      } else {
        seenCertNos.add(certificateNo);
      }
    }

    if (messages.length) {
      errors.push({ row: r.sheetRow, messages });
      continue;
    }

    valid.push({
      sheetRow: r.sheetRow,
      name: normalizeWhitespace(r.name),
      certificationId: prog!.id,
      duration: normalizeWhitespace(r.duration),
      startDate: start!,
      completionDate: completion!,
      rNr: rNrRaw as "R" | "NR",
      cpdRef: r.cpdRef || defaultCpd,
      remarks: r.remarks ? normalizeWhitespace(r.remarks) : null,
      srNo,
      certificateNo,
    });
  }

  // DB uniqueness checks for certificate numbers and sr_nos
  if (valid.length) {
    const certNos = valid
      .map((v) => v.certificateNo)
      .filter((c): c is string => !!c);
    if (certNos.length) {
      const existing = await prisma.studentCertification.findMany({
        where: { certificateNo: { in: certNos } },
        select: { certificateNo: true },
      });
      const existingSet = new Set(existing.map((e) => e.certificateNo));
      for (const v of [...valid]) {
        if (v.certificateNo && existingSet.has(v.certificateNo)) {
          errors.push({
            row: v.sheetRow,
            messages: [
              `Certificate Number already exists: ${v.certificateNo}`,
            ],
          });
          const idx = valid.indexOf(v);
          if (idx >= 0) valid.splice(idx, 1);
        }
      }
    }

    const srNos = valid.map((v) => v.srNo).filter((n): n is number => n !== null);
    if (srNos.length) {
      const existingSr = await prisma.studentCertification.findMany({
        where: { srNo: { in: srNos } },
        select: { srNo: true },
      });
      const existingSrSet = new Set(existingSr.map((e) => e.srNo));
      for (const v of [...valid]) {
        if (v.srNo !== null && existingSrSet.has(v.srNo)) {
          errors.push({
            row: v.sheetRow,
            messages: [`Srno already used: ${v.srNo}`],
          });
          const idx = valid.indexOf(v);
          if (idx >= 0) valid.splice(idx, 1);
        }
      }
    }
  }

  return { valid, errors };
}

export async function importStudents(
  rows: ImportRow[],
  opts: { importValidOnly: boolean; actorUserId: string },
): Promise<{ imported: number; failed: number; errors: ImportError[] }> {
  if (rows.length > 5000) {
    throw new AppError(400, "Maximum 5000 rows per import");
  }

  const { valid, errors } = await validateRows(rows);

  if (!opts.importValidOnly && errors.length > 0) {
    return { imported: 0, failed: errors.length, errors };
  }

  if (!valid.length) {
    return { imported: 0, failed: errors.length, errors };
  }

  const imported = await prisma.$transaction(async (tx) => {
    let count = 0;
    let maxSr = 0;

    for (const v of valid) {
      let srNo: number;
      if (v.srNo !== null) {
        srNo = v.srNo;
        maxSr = Math.max(maxSr, srNo);
      } else {
        srNo = await nextSrNo(tx);
        maxSr = Math.max(maxSr, srNo);
      }

      const certificateNo =
        v.certificateNo ||
        buildCertificateNumber(v.cpdRef, v.rNr, srNo);

      // Final uniqueness within transaction
      const clash = await tx.studentCertification.findUnique({
        where: { certificateNo },
      });
      if (clash) {
        if (!opts.importValidOnly) {
          throw new AppError(409, `Certificate number conflict: ${certificateNo}`);
        }
        errors.push({
          row: v.sheetRow,
          messages: [`Certificate Number already exists: ${certificateNo}`],
        });
        continue;
      }

      const student = await tx.student.create({
        data: { name: v.name },
      });

      await tx.studentCertification.create({
        data: {
          studentId: student.id,
          certificationId: v.certificationId,
          cpdRef: v.cpdRef,
          rNr: v.rNr,
          srNo,
          duration: v.duration,
          startDate: new Date(`${v.startDate}T00:00:00.000Z`),
          completionDate: new Date(`${v.completionDate}T00:00:00.000Z`),
          certificateNo,
          remarks: v.remarks,
          status: "pending",
        },
      });

      await logActivity(tx, {
        studentId: student.id,
        label: "Student imported",
        detail: certificateNo,
        actorUserId: opts.actorUserId,
      });

      count++;
    }

    if (maxSr > 0) {
      await advanceSrNoPast(tx, maxSr);
    }

    return count;
  });

  return {
    imported,
    failed: errors.length,
    errors,
  };
}

export function jsonRowsToImportRows(
  rows: Record<string, unknown>[],
): ImportRow[] {
  return rows.map((r, i) => ({
    cpdRef: cellStr(r["CPD REF"] ?? r.cpdRef),
    rNr: cellStr(r["R / NR"] ?? r.rNr),
    srNo: cellStr(r.Srno ?? r.srNo),
    certification: cellStr(r.Certification ?? r.certification),
    name: cellStr(r.Name ?? r.name),
    duration: cellStr(r.Duration ?? r.duration),
    startDate: cellStr(r["Start Date"] ?? r.startDate),
    completionDate: cellStr(r["Completion Date"] ?? r.completionDate),
    certificateNo: cellStr(r["Certificate Number"] ?? r.certificateNo),
    remarks: cellStr(r.Remarks ?? r.remarks),
    sheetRow: i + 2, // assume header was row 1
  }));
}
