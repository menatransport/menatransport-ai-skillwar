/**
 * Shared Thai labels, tone classes and formatters for the UI.
 * Display mappings only: no analysis result is stored here.
 */
import corridorsData from "@/data/reference/bkk-road-corridors.json";
import type {
  AgencyGroup,
  AnalysisResult,
  ConflictEntry,
  ConflictLevel,
  RoadSide,
  StageName,
  StageStatus,
} from "@/types/contract";

export { STAGE_ORDER } from "@/types/contract";

export const STAGE_LABEL_TH: Record<StageName, { title: string; detail: string }> = {
  extractAndNormalizePlan: {
    title: "สกัดและจัดมาตรฐานพิกัดถนน",
    detail: "AI อ่านเอกสาร แปลงเลขไทย และจับคู่ชื่อถนนพ้อง",
  },
  retrieveCorridorAndProjects: {
    title: "ค้นข้อมูลอ้างอิงแนวถนนและแผนงานเดิม",
    detail: "ค้นไม้บรรทัด กม. ทะเบียนถนนค้ำประกัน และราคากลาง (ไม่ใช้ AI)",
  },
  analyzeConflictAndSynthesizeOrder: {
    title: "วิเคราะห์จุดทับซ้อนและร่างหนังสือ",
    detail: "AI คำนวณระยะทับซ้อน ช่วงเวลา และงบที่ประหยัดได้",
  },
  applyPostProcessGuardrails: {
    title: "ตรวจความถูกต้องและปกปิดข้อมูลส่วนบุคคล",
    detail: "ตรวจขอบเขตคะแนน งบไม่ติดลบ และปกปิดข้อมูลตาม PDPA (ไม่ใช้ AI)",
  },
};

export const STAGE_STATUS_TH: Record<StageStatus, string> = {
  waiting: "รอคิว",
  running: "กำลังทำงาน",
  completed: "เสร็จสิ้น",
  failed: "ล้มเหลว",
  skipped: "ข้าม",
};

export type Tone = "critical" | "high" | "normal" | "clarify";

export const LEVEL_META: Record<ConflictLevel, { labelTh: string; actionTh: string; tone: Tone }> = {
  CRITICAL: { labelTh: "วิกฤต", actionTh: "ระงับการขุดแยก ต้องยุบรวมแผนขุด", tone: "critical" },
  HIGH: { labelTh: "สูง", actionTh: "ต้องปรับตารางเวลาหรือประสานข้ามหน่วยงาน", tone: "high" },
  NORMAL: { labelTh: "ปกติ", actionTh: "ไม่พบการทับซ้อนในช่วงและฝั่งถนนเดียวกัน", tone: "normal" },
  NEEDS_CLARIFICATION: { labelTh: "ขอข้อมูลเพิ่ม", actionTh: "พิกัดไม่ชัดเจน ขอผังกิโลเมตรหรือจุดสังเกตเพิ่ม", tone: "clarify" },
};

/** Full static class strings so Tailwind can see them (no string building). */
export const TONE_CLASSES: Record<
  Tone,
  { dot: string; onDot: string; soft: string; text: string; border: string; badge: string }
> = {
  critical: {
    dot: "bg-critical",
    onDot: "text-white",
    soft: "bg-critical-bg",
    text: "text-critical-fg",
    border: "border-critical",
    badge: "bg-critical-bg text-critical-fg border-critical",
  },
  high: {
    dot: "bg-high",
    // orange/yellow is too light for white text
    onDot: "text-ink",
    soft: "bg-high-bg",
    text: "text-high-fg",
    border: "border-high",
    badge: "bg-high-bg text-high-fg border-high",
  },
  normal: {
    dot: "bg-normal",
    onDot: "text-white",
    soft: "bg-normal-bg",
    text: "text-normal-fg",
    border: "border-normal",
    badge: "bg-normal-bg text-normal-fg border-normal",
  },
  clarify: {
    dot: "bg-clarify",
    onDot: "text-ink",
    soft: "bg-clarify-bg",
    text: "text-clarify-fg",
    border: "border-clarify",
    badge: "bg-clarify-bg text-clarify-fg border-clarify",
  },
};

export const ROAD_SIDE_TH: Record<RoadSide, string> = {
  ODD: "ฝั่งซอยเลขคี่",
  EVEN: "ฝั่งซอยเลขคู่",
  BOTH_SIDES: "ทั้งสองฝั่งถนน",
  CENTRAL: "ผิวจราจรกลาง / เกาะกลาง",
  UNKNOWN: "ไม่ระบุฝั่งถนน",
};

/** Thai direction labels (Req 9.1). The shared contract has no direction field yet, so keys are not typed against it. */
export const DIRECTION_TH = {
  INBOUND: "ขาเข้า",
  OUTBOUND: "ขาออก",
  BOTH: "ทั้งขาเข้าและขาออก",
  UNKNOWN: "ไม่ระบุทิศทาง",
} as const;

export const AGENCY_GROUP_TH: Record<AgencyGroup, string> = {
  BMA_PUBLIC_WORKS: "กทม. สำนักการโยธา (สนย.)",
  BMA_DRAINAGE: "กทม. สำนักการระบายน้ำ (สนน.)",
  BMA_DISTRICT_OFFICE: "กทม. สำนักงานเขต (ฝ่ายโยธาเขต)",
  MEA: "การไฟฟ้านครหลวง (กฟน.)",
  MWA: "การประปานครหลวง (กปน.)",
  TELECOM: "กลุ่มสื่อสารและโทรคมนาคม",
  MRTA: "การรถไฟฟ้าขนส่งมวลชนแห่งประเทศไทย (รฟม.)",
  PTT: "บมจ. ปตท. (ท่อก๊าซธรรมชาติ)",
  HIGHWAYS_GROUP: "กรมทางหลวง / ทางหลวงชนบท / กทพ.",
  OTHER: "หน่วยงานอื่น",
};

/** Short agency names for dense rows (case strip, legend). */
export const AGENCY_SHORT_TH: Record<AgencyGroup, string> = {
  BMA_PUBLIC_WORKS: "สนย. กทม.",
  BMA_DRAINAGE: "สนน. กทม.",
  BMA_DISTRICT_OFFICE: "สำนักงานเขต",
  MEA: "กฟน.",
  MWA: "กปน.",
  TELECOM: "สื่อสาร",
  MRTA: "รฟม.",
  PTT: "ปตท.",
  HIGHWAYS_GROUP: "ทล./ทช./กทพ.",
  OTHER: "อื่นๆ",
};

export const AGENCY_GROUPS: readonly AgencyGroup[] = [
  "BMA_PUBLIC_WORKS",
  "BMA_DRAINAGE",
  "BMA_DISTRICT_OFFICE",
  "MEA",
  "MWA",
  "TELECOM",
  "MRTA",
  "PTT",
  "HIGHWAYS_GROUP",
  "OTHER",
];

export const LEVEL_ORDER: readonly ConflictLevel[] = ["CRITICAL", "HIGH", "NEEDS_CLARIFICATION", "NORMAL"];

/** Agency colour per group (legend dots, existing-project lines). Full class strings for Tailwind. */
export const AGENCY_DOT_CLASS: Record<AgencyGroup, string> = {
  BMA_PUBLIC_WORKS: "bg-agency-bma",
  BMA_DRAINAGE: "bg-agency-bma",
  BMA_DISTRICT_OFFICE: "bg-agency-bma",
  MEA: "bg-agency-mea",
  MWA: "bg-agency-mwa",
  TELECOM: "bg-agency-telecom",
  MRTA: "bg-agency-mrta",
  PTT: "bg-agency-ptt",
  HIGHWAYS_GROUP: "bg-agency-highways",
  OTHER: "bg-ink-3",
};

/** BMA reference repair costs, domain-rules.md section 4 (static reference, not an AI result). */
export const BMA_REFERENCE_COSTS = {
  asphaltPerSqm: 650,
  concretePerSqm: 1200,
  trafficManagementPerProjectKm: 150000,
  averageTrenchWidthM: 2.5,
} as const;

const ROAD_NAMES: Record<string, string> = Object.fromEntries(
  corridorsData.corridors.map((c) => [c.canonicalRoadId, c.roadNameStandard]),
);

/** Thai standard road name for a canonicalRoadId; falls back to the id itself. */
export function roadDisplayName(canonicalRoadId: string | null): string {
  if (!canonicalRoadId) return "ไม่ระบุถนน";
  return ROAD_NAMES[canonicalRoadId] ?? canonicalRoadId;
}

/** Warranty highlight (Req 9.4): explicit flag first, rule text as fallback. */
export function isWarrantyConflict(entry: ConflictEntry): boolean {
  return entry.isWarrantyViolation ?? /ค้ำประกัน|warranty/i.test(entry.ruleApplied);
}

const numberFormatter = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

export function formatNumber(n: number): string {
  return Number.isFinite(n) ? numberFormatter.format(n) : "-";
}

export function formatBaht(n: number): string {
  return `${formatNumber(n)} บาท`;
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "-";
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} วินาที`;
}

export function formatThaiDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

/** Thai sentence summarising a result, for the voice assistant. Built only from the result. */
export function buildResultSpeechTh(result: AnalysisResult): string {
  if (!result.isRelevant) {
    return result.notRelevantMessage ?? "เอกสารนี้ไม่ใช่แผนงานก่อสร้างหรือสาธารณูปโภค";
  }
  const meta = LEVEL_META[result.conflictLevel];
  const loc = result.roadLocation;
  const parts = [
    `ผลการตรวจ ระดับ${meta.labelTh} คะแนน ${result.conflictScore} จาก 100.`,
    `${meta.actionTh}.`,
    `${roadDisplayName(loc.canonicalRoadId)}${loc.soiRange ? ` ช่วง ${loc.soiRange}` : ""} ${ROAD_SIDE_TH[loc.roadSide]}.`,
    `พบโครงการทับซ้อน ${result.conflicts.length} รายการ.`,
    `งบซ่อมผิวจราจรที่ประหยัดได้ประมาณ ${formatBaht(result.savingsEstimateTHB)}.`,
  ];
  if (result.pttMarkingRequired) parts.push("คำเตือนความปลอดภัย ต้องให้วิศวกร ปตท. ร่วมชี้แนวท่อก๊าซก่อนขุด.");
  if (result.jurisdictionAlert) parts.push(result.jurisdictionAlert);
  if (result.conflictLevel === "NEEDS_CLARIFICATION" && result.clarificationRequestText) {
    parts.push(result.clarificationRequestText);
  }
  return parts.join(" ");
}
