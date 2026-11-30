import type { AnalysisResult, ConflictLevel, Stage1Result, Stage3Result } from "@/types/contract";

/**
 * Stage 4: deterministic validation and safety. Never calls the AI.
 * Also holds PDPA masking, which the case store reuses.
 */

export const MIN_EXTRACTION_CONFIDENCE = 60;

export const CLARIFICATION_REQUEST_TH =
  "ข้อมูลตำแหน่งในเอกสารยังไม่เพียงพอที่จะระบุจุดขุดได้อย่างแม่นยำ (ไม่ระบุช่วงซอยหรือจุดสังเกต หรือความมั่นใจในการอ่านต่ำ) " +
  "กรุณาส่งผังหรือแบบแสดงตำแหน่งระดับกิโลเมตร พร้อมจุดเริ่มต้นและจุดสิ้นสุดของแนวขุด เพื่อให้ระบบตรวจสอบอีกครั้ง";

// ---------------------------------------------------------------------------
// PDPA masking
// ---------------------------------------------------------------------------

const DIGIT = "[0-9๐-๙]";
const NOT_DIGIT_BEFORE = `(?<!${DIGIT})`;
const NOT_DIGIT_AFTER = `(?!${DIGIT})`;

/** 13-digit national ID, plain or written as 1-2345-67890-12-3 (spaces allowed). */
const NATIONAL_ID = new RegExp(
  `${NOT_DIGIT_BEFORE}${DIGIT}[-\\s]?${DIGIT}{4}[-\\s]?${DIGIT}{5}[-\\s]?${DIGIT}{2}[-\\s]?${DIGIT}${NOT_DIGIT_AFTER}`,
  "g",
);

/**
 * The same ID written with dashes where OCR may have read a digit as a look-alike letter
 * (O for 0, I or l for 1), as in 1-1005-O0234-56-7. The dashes make the structure certain.
 */
const LOOKALIKE = "[0-9๐-๙OoIl]";
const NATIONAL_ID_DASHED = new RegExp(
  `(?<![0-9๐-๙A-Za-z])${DIGIT}-${LOOKALIKE}{4}-${LOOKALIKE}{5}-${LOOKALIKE}{2}-${LOOKALIKE}(?![0-9๐-๙A-Za-z])`,
  "g",
);

/** Thai mobile number starting 06, 08 or 09, written 0812345678, 081-234-5678 or 081 234 5678. */
const MOBILE_LOCAL = new RegExp(
  `${NOT_DIGIT_BEFORE}([0๐][6-9๖-๙]${DIGIT})[-\\s]?${DIGIT}{3}[-\\s]?${DIGIT}{4}${NOT_DIGIT_AFTER}`,
  "g",
);

/** The same number written with the country code, +66 81 234 5678. */
const MOBILE_INTERNATIONAL = new RegExp(
  `\\+66[-\\s]?([6-9๖-๙]${DIGIT})[-\\s]?${DIGIT}{3}[-\\s]?${DIGIT}{4}${NOT_DIGIT_AFTER}`,
  "g",
);

/**
 * Masks Thai mobile numbers (081-234-5678 becomes 081-XXX-XXXX) and 13-digit national
 * ID numbers (becomes X-XXXX-XXXXX-XX-X). Masked text is not changed by a second pass.
 */
export function maskPdpa(text: string): string {
  return text
    .replace(NATIONAL_ID, "X-XXXX-XXXXX-XX-X")
    .replace(NATIONAL_ID_DASHED, "X-XXXX-XXXXX-XX-X")
    .replace(MOBILE_INTERNATIONAL, "+66 $1-XXX-XXXX")
    .replace(MOBILE_LOCAL, "$1-XXX-XXXX");
}

/** Applies maskPdpa to every string inside a value (objects and arrays included). */
export function maskPdpaDeep<T>(value: T): T {
  if (typeof value === "string") return maskPdpa(value) as T;
  if (Array.isArray(value)) return value.map((item) => maskPdpaDeep(item)) as T;
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = maskPdpaDeep(item);
    return out as T;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Guardrails
// ---------------------------------------------------------------------------

function isBlank(value: string | null | undefined): boolean {
  return value === null || value === undefined || value.trim() === "";
}

export function levelForScore(score: number): Exclude<ConflictLevel, "NEEDS_CLARIFICATION"> {
  if (score >= 75) return "CRITICAL";
  if (score >= 50) return "HIGH";
  return "NORMAL";
}

/** True when the extracted location is too weak to act on (domain-rules.md section 3). */
export function needsClarification(stage1: Pick<Stage1Result, "extractionConfidence" | "roadLocation">): boolean {
  const confidence = Number.isFinite(stage1.extractionConfidence) ? stage1.extractionConfidence : 0;
  const { soiRange, landmarkStart, landmarkEnd } = stage1.roadLocation;
  const noLocation = isBlank(soiRange) && isBlank(landmarkStart) && isBlank(landmarkEnd);
  return confidence < MIN_EXTRACTION_CONFIDENCE || noLocation;
}

export interface GuardrailOutput {
  result: AnalysisResult;
  /** Thai notes on every value the guardrail changed. The orchestrator writes them to the Stage 4 trace message. */
  corrections: string[];
}

export function applyGuardrails(stage1: Stage1Result, stage3: Stage3Result): GuardrailOutput {
  const corrections: string[] = [];

  // 1. score: integer from 0 to 100
  let score = stage3.conflictScore;
  if (!Number.isFinite(score)) {
    corrections.push("คะแนนความขัดแย้งไม่ใช่ตัวเลข ปรับเป็น 0");
    score = 0;
  } else {
    const clamped = Math.min(100, Math.max(0, Math.round(score)));
    if (score < 0 || score > 100) corrections.push(`คะแนนความขัดแย้ง ${score} อยู่นอกช่วง 0-100 ปรับเป็น ${clamped}`);
    score = clamped;
  }

  // 2. savings: never negative
  let savings = stage3.savingsEstimateTHB;
  if (!Number.isFinite(savings) || savings < 0) {
    corrections.push(`งบที่ประหยัดได้ (${String(savings)}) ไม่ถูกต้อง ปรับเป็น 0`);
    savings = 0;
  }

  const confidence = Number.isFinite(stage1.extractionConfidence)
    ? Math.min(100, Math.max(0, stage1.extractionConfidence))
    : 0;

  // 3. level: uncertainty override first, then the score band
  let level: ConflictLevel;
  if (needsClarification(stage1)) {
    level = "NEEDS_CLARIFICATION";
    if (stage3.conflictLevel !== level) {
      corrections.push("ความมั่นใจในการอ่านพิกัดต่ำหรือไม่ระบุช่วงซอย/จุดสังเกต จึงเปลี่ยนสถานะเป็นต้องขอข้อมูลเพิ่ม");
    }
  } else if (stage3.conflictLevel === "NEEDS_CLARIFICATION") {
    level = "NEEDS_CLARIFICATION";
  } else {
    level = levelForScore(score);
    if (stage3.conflictLevel !== level) {
      corrections.push(`ระดับ ${stage3.conflictLevel} ไม่ตรงกับคะแนน ${score} ปรับเป็น ${level}`);
    }
  }

  // 4. order text and clarification request
  let orderText = stage3.jointTrenchingOrderText;
  let clarificationRequestText: string | undefined;
  if (level === "NEEDS_CLARIFICATION") {
    if (orderText !== undefined) corrections.push("ตัดร่างหนังสือสั่งยุบรวมแผนขุดออก เพราะยังไม่ยืนยันตำแหน่ง");
    orderText = undefined;
    clarificationRequestText = CLARIFICATION_REQUEST_TH;
  } else if (level === "NORMAL" && orderText !== undefined) {
    corrections.push("ตัดร่างหนังสือสั่งยุบรวมแผนขุดออก เพราะไม่พบการซ้อนทับ");
    orderText = undefined;
  }

  const result: AnalysisResult = {
    isRelevant: true,
    roadLocation: stage1.roadLocation,
    extractionConfidence: confidence,
    agency: stage1.agency,
    agencyGroup: stage1.agencyGroup,
    conflictScore: score,
    conflictLevel: level,
    conflicts: stage3.conflicts,
    savingsEstimateTHB: savings,
    savingsInputs: stage3.savingsInputs,
    planKmStart: stage3.planKmStart,
    planKmEnd: stage3.planKmEnd,
    jurisdictionAlert: stage3.jurisdictionAlert,
    pttMarkingRequired: stage3.pttMarkingRequired,
    clarificationRequestText,
    jointTrenchingOrderText: orderText,
  };

  // 5. mask personal data in every text field
  return { result: maskPdpaDeep(result), corrections };
}

/** Result for a document that is not a roadwork or utility plan. No conflict, savings or order data. */
export function buildNotRelevantResult(message: string, stage1?: Pick<Stage1Result, "agency" | "agencyGroup">): AnalysisResult {
  return maskPdpaDeep<AnalysisResult>({
    isRelevant: false,
    roadLocation: { canonicalRoadId: null, soiRange: null, landmarkStart: null, landmarkEnd: null, roadSide: "UNKNOWN" },
    extractionConfidence: 0,
    agency: stage1?.agency ?? "",
    agencyGroup: stage1?.agencyGroup ?? null,
    conflictScore: 0,
    conflictLevel: "NORMAL",
    conflicts: [],
    savingsEstimateTHB: 0,
    notRelevantMessage: message,
  });
}
