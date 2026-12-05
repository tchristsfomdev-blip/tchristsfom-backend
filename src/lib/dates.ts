/** Parse YYYY-MM-DD or DD/MM/YYYY or Excel serial (1900 system). */
export function parseFlexibleDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return toIsoDate(value);
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return excelSerialToIso(value);
  }

  const raw = String(value).trim();
  if (!raw) return null;

  // Excel serial as string
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const n = Number(raw);
    if (n > 20000 && n < 100000) return excelSerialToIso(n);
  }

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(`${raw}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) return raw;
    return null;
  }

  // DD/MM/YYYY
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const d = new Date(`${iso}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime())) return null;
    return iso;
  }

  return null;
}

export function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Excel 1900 date system serial → YYYY-MM-DD.
 * Uses the standard 25569 offset (Excel serial for 1970-01-01), which
 * already accounts for Excel's bogus 1900 leap day for modern dates.
 */
export function excelSerialToIso(serial: number): string | null {
  const whole = Math.floor(serial);
  if (whole < 1) return null;
  const ms = (whole - 25569) * 86_400_000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return toIsoDate(d);
}

export function parseIsoDateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}
