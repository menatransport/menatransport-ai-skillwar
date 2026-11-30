import { toArabicDigits } from "./thaiNumerals";

/** Whitespace and line breaks removed, Thai numerals converted, English lower-cased. Used to compare Thai text that OCR may have spaced oddly. */
export function normalizeForMatch(text: string): string {
  return toArabicDigits(text).replace(/\s+/g, "").toLowerCase();
}
