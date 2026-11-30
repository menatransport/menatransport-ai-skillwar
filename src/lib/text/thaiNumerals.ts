const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";

/**
 * Converts Thai numerals (๐-๙) to Arabic numerals (0-9).
 * Changes only the numeral characters. Every other character stays as it is.
 */
export function toArabicDigits(text: string): string {
  return text.replace(/[๐-๙]/g, (digit) => String(THAI_DIGITS.indexOf(digit)));
}
