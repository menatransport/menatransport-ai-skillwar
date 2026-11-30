import { toArabicDigits } from "@/lib/text/thaiNumerals";

const MONTHS: Record<string, number> = {
  // Thai abbreviations (dots removed)
  มค: 1, กพ: 2, มีค: 3, เมย: 4, พค: 5, มิย: 6, กค: 7, สค: 8, กย: 9, ตค: 10, พย: 11, ธค: 12,
  // Thai full names
  มกราคม: 1, กุมภาพันธ์: 2, มีนาคม: 3, เมษายน: 4, พฤษภาคม: 5, มิถุนายน: 6,
  กรกฎาคม: 7, สิงหาคม: 8, กันยายน: 9, ตุลาคม: 10, พฤศจิกายน: 11, ธันวาคม: 12,
  // English (lower case)
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Converts a Thai or Gregorian year to Gregorian. Two-digit years are read as Buddhist Era 25xx. */
function toGregorianYear(raw: number): number {
  if (raw < 100) return 2500 + raw - 543;
  if (raw >= 2400) return raw - 543;
  return raw;
}

/**
 * Reads one date such as "28 ต.ค. 67", "23. ธ.ค. 67", "24 Oct 67" or "11 มิ.ย. 68"
 * and returns the month as "YYYY-MM" (Gregorian). Returns null if it cannot be read.
 */
export function parseThaiDateToMonth(text: string): string | null {
  const cleaned = toArabicDigits(text).trim();
  const match = cleaned.match(/^(\d{1,2})\.?\s+([A-Za-z\u0E00-\u0E7F.]+?)\s*(\d{2,4})$/);
  if (!match) return null;
  const monthKey = match[2].replace(/\./g, "").toLowerCase();
  const month = MONTHS[monthKey];
  if (!month) return null;
  const year = toGregorianYear(Number(match[3]));
  if (!Number.isFinite(year)) return null;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Reads a range such as "28 มี.ค. 68 - 29 มี.ค. 70" into start and end months. */
export function parseThaiDateRange(text: string): { startMonth: string | null; endMonth: string | null } {
  const parts = toArabicDigits(text).split(/\s+[-–]\s+/);
  if (parts.length !== 2) return { startMonth: null, endMonth: null };
  return { startMonth: parseThaiDateToMonth(parts[0]), endMonth: parseThaiDateToMonth(parts[1]) };
}
