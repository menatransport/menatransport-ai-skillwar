import { normalizeForMatch } from "@/lib/text/matchText";

/**
 * Relevance guard for Stage 1. Runs on the text read from the document, before any AI call.
 * It only removes documents that are clearly unrelated. One keyword is enough to pass,
 * and the AI still decides `isRelevant` for everything that passes.
 */

/** Thai words that appear in roadwork, utility and official-request documents. Tune this list freely. */
export const ROADWORK_KEYWORDS: readonly string[] = [
  // roads and places
  "ถนน", "ซอย", "ทางเท้า", "ผิวจราจร", "จราจร", "สะพาน", "อุโมงค์", "กม.", "กรุงเทพ", "แขวง", "เขต",
  // work types
  "ขุด", "วางท่อ", "ท่อระบายน้ำ", "ท่อประปา", "ท่อร้อยสาย", "ท่อก๊าซ", "ร้อยสาย", "สายไฟ", "ก่อสร้าง",
  "ปรับปรุง", "ซ่อมบำรุง", "ซ่อมแซม", "คืนผิว", "บ่อพัก",
  // agencies
  "ประปา", "การไฟฟ้า", "ไฟฟ้า", "โทรคมนาคม", "สื่อสาร", "รถไฟฟ้า", "ปตท", "ทางหลวง", "ทางด่วน",
  "สำนักการโยธา", "สำนักการระบายน้ำ", "สำนักงานเขต", "กทม",
  // official documents
  "โครงการ", "งบประมาณ", "ประกาศ", "บันทึกข้อความ", "ขออนุญาต", "ใบอนุญาต",
];

const NORMALIZED_KEYWORDS = ROADWORK_KEYWORDS.map((keyword) => ({ keyword, normalized: normalizeForMatch(keyword) }));

/** OCR average confidence (0-100) at or above which a text with no keyword is trusted enough to reject. */
export const OCR_TRUST_CONFIDENCE_PCT = 50;

/** Longest text sent to the AI. */
export const MAX_DOCUMENT_CHARS = 20000;

export const NOT_ROADWORK_MESSAGE_TH =
  "เอกสารนี้ไม่ใช่แผนงานก่อสร้าง ขุดถนน หรือสาธารณูปโภค ระบบจึงไม่วิเคราะห์ต่อ กรุณาตรวจสอบไฟล์หรือข้อความแล้วส่งใหม่";

export const NO_TEXT_MESSAGE_TH =
  "ไม่พบข้อความที่อ่านได้ในเอกสารนี้ (อาจเป็นรูปภาพทั่วไปหรือไฟล์ไม่ชัด) กรุณาส่งเอกสารที่ชัดเจนกว่าเดิม";

export type RelevanceVerdict =
  | "PROCEED"
  | "REJECT_NOT_ROADWORK"
  | "REJECT_NO_TEXT"
  | "FALLBACK_TO_MULTIMODAL";

export interface RelevanceAssessment {
  verdict: RelevanceVerdict;
  matchedKeywords: string[];
  /** Thai message for the two REJECT verdicts. */
  messageTh?: string;
}

export function assessRelevance(input: {
  text: string;
  source: "PASTED" | "OCR";
  /** Average OCR confidence, 0-100. Required to reject OCR text; when missing, OCR text is never rejected. */
  ocrConfidencePct?: number;
}): RelevanceAssessment {
  const normalized = normalizeForMatch(input.text);
  if (normalized.length === 0) {
    return { verdict: "REJECT_NO_TEXT", matchedKeywords: [], messageTh: NO_TEXT_MESSAGE_TH };
  }

  const matchedKeywords = NORMALIZED_KEYWORDS.filter((k) => normalized.includes(k.normalized)).map((k) => k.keyword);
  if (matchedKeywords.length > 0) return { verdict: "PROCEED", matchedKeywords };

  const trusted =
    input.source === "PASTED" ||
    (input.ocrConfidencePct !== undefined && input.ocrConfidencePct >= OCR_TRUST_CONFIDENCE_PCT);
  if (trusted) return { verdict: "REJECT_NOT_ROADWORK", matchedKeywords, messageTh: NOT_ROADWORK_MESSAGE_TH };
  return { verdict: "FALLBACK_TO_MULTIMODAL", matchedKeywords };
}

/** Removes control characters and limits the text length. Reports whether the text was shortened. */
export function prepareDocumentText(text: string, maxChars: number = MAX_DOCUMENT_CHARS): { text: string; truncated: boolean } {
  const cleaned = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  return cleaned.length > maxChars ? { text: cleaned.slice(0, maxChars), truncated: true } : { text: cleaned, truncated: false };
}
