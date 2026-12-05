/** Trim and collapse internal whitespace. */
export function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function normalizeKey(value: string): string {
  return normalizeWhitespace(value).toLowerCase();
}

export function toLowerEmail(email: string): string {
  return email.trim().toLowerCase();
}
