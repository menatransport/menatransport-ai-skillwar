import type {
  ConflictEntry,
  ExistingProject,
  ProjectRoadSide,
  ReferenceCosts,
  RoadSide,
  SavingsInputs,
  SideRelation,
} from "@/types/contract";

/**
 * Deterministic conflict rules from domain-rules.md sections 2 to 4.
 * The AI places the new work on the kilometer chain and reads the flags from the document.
 * Everything below (overlap, time gap, level, score, savings) is computed here, not by the AI.
 */

export const DIRECT_OVERLAP_MIN_METERS = 100;
export const CRITICAL_GAP_MONTHS = 6;
export const HIGH_GAP_MONTHS = 12;
export const WARRANTY_MONTHS = 24;
export const PTT_DEPTH_THRESHOLD_METERS = 1.2;

export type Severity = "NORMAL" | "HIGH" | "CRITICAL";
const RANK: Record<Severity, number> = { NORMAL: 0, HIGH: 1, CRITICAL: 2 };

// ---------------------------------------------------------------------------
// Space
// ---------------------------------------------------------------------------

/** Overlap in meters of two kilometer ranges on the same road. Zero when they only touch or do not meet. */
export function overlapMeters(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const low = Math.max(Math.min(aStart, aEnd), Math.min(bStart, bEnd));
  const high = Math.min(Math.max(aStart, aEnd), Math.max(bStart, bEnd));
  return Math.max(0, Number(((high - low) * 1000).toFixed(3)));
}

/** Same side (or central carriageway or both sides), opposite sides, or unknown when the new plan's side is not stated. */
export function sideRelation(planSide: RoadSide, other: ProjectRoadSide): SideRelation {
  if (other === "BOTH_SIDES" || other === "CENTRAL" || planSide === "BOTH_SIDES" || planSide === "CENTRAL") return "SAME";
  if (planSide === "UNKNOWN") return "UNKNOWN";
  return planSide === other ? "SAME" : "OPPOSITE";
}

// ---------------------------------------------------------------------------
// Time (months as YYYY-MM)
// ---------------------------------------------------------------------------

export function monthIndex(month: string | null | undefined): number | null {
  const match = month?.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  return match ? Number(match[1]) * 12 + Number(match[2]) - 1 : null;
}

export interface MonthInterval {
  start: number;
  end: number;
}

/** The months a plan runs. One known end is used for both ends. Null when no month is known. */
export function planInterval(period: { startMonth: string | null; endMonth: string | null }): MonthInterval | null {
  const start = monthIndex(period.startMonth);
  const end = monthIndex(period.endMonth);
  if (start === null && end === null) return null;
  return { start: start ?? end!, end: end ?? start! };
}

/** The months an existing project occupies the road: its works, or its completion month. */
export function projectInterval(project: Pick<ExistingProject, "startMonth" | "endMonth" | "completedMonth">): MonthInterval | null {
  const start = monthIndex(project.startMonth);
  const end = monthIndex(project.endMonth);
  if (start !== null && end !== null) return { start, end };
  const done = monthIndex(project.completedMonth);
  return done === null ? null : { start: done, end: done };
}

/** 0 when the periods share a month, otherwise the months between them. Null when either is unknown. */
export function gapMonths(a: MonthInterval | null, b: MonthInterval | null): number | null {
  if (!a || !b) return null;
  if (a.start <= b.end && b.start <= a.end) return 0;
  return Math.max(a.start - b.end, b.start - a.end);
}

export type WarrantyStatus = "YES" | "NO" | "UNKNOWN";

/** Whether the new work starts while the existing road is still under warranty. */
export function warrantyStatus(project: ExistingProject, plan: MonthInterval | null): WarrantyStatus {
  const completed = monthIndex(project.completedMonth);
  const expires = monthIndex(project.warrantyExpiresMonth) ?? (completed === null ? null : completed + WARRANTY_MONTHS);
  const underWarranty = project.status === "COMPLETED_UNDER_WARRANTY" || project.warrantyExpiresMonth !== undefined;
  if (!underWarranty || expires === null) return "NO";
  if (!plan) return "UNKNOWN";
  return plan.start <= expires ? "YES" : "NO";
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

export interface PlanFacts {
  kmStart: number;
  kmEnd: number;
  roadSide: RoadSide;
  period: { startMonth: string | null; endMonth: string | null };
  excavationDepthMeters: number | null;
  surfaceType: "ASPHALT" | "CONCRETE" | null;
  /** Agency that owns the road if it is not BMA, from the AI's reading of the document. */
  roadOwnerIfNotBma: string | null;
  overlapsPttGasPipeline: boolean;
  overlapsMrtaStructure: boolean;
}

export interface ConflictAnalysis {
  level: Severity;
  score: number;
  conflicts: ConflictEntry[];
  savingsEstimateTHB: number;
  savingsInputs?: SavingsInputs;
  /** Length of the merged same-side overlaps that justify joint trenching. */
  directOverlapMeters: number;
  pttMarkingRequired: boolean;
  jurisdictionAlert?: string;
  /** Agency names of the projects that conflict at HIGH or CRITICAL, without duplicates. */
  involvedAgencies: string[];
}

const LEVEL_BASE: Record<Severity, number> = { CRITICAL: 80, HIGH: 60, NORMAL: 10 };
const LEVEL_MAX: Record<Severity, number> = { CRITICAL: 100, HIGH: 74, NORMAL: 49 };

function worst(a: Severity, b: Severity): Severity {
  return RANK[a] >= RANK[b] ? a : b;
}

interface Classified {
  severity: Severity;
  rule: string;
  bottleneck?: string;
  warrantyViolation: boolean;
}

function classify(
  relation: SideRelation,
  overlap: number,
  gap: number | null,
  warranty: WarrantyStatus,
  project: ExistingProject,
): Classified {
  const direct = relation === "SAME" && overlap >= DIRECT_OVERLAP_MIN_METERS;
  const gapText = gap === null ? "" : gap === 0 ? "ช่วงเวลาเดียวกัน" : `ห่างกัน ${gap} เดือน`;

  if (relation === "OPPOSITE") {
    if (gap === 0) {
      return {
        severity: "HIGH",
        rule: "คนละฝั่งถนน ไม่ทับซ้อนแนวหลุมขุดโดยตรง แต่ขุดในช่วงเวลาเดียวกัน",
        bottleneck: "ปิดช่องจราจรทั้งสองฝั่งพร้อมกัน เสี่ยงคอขวดจราจรสะสม ควรเหลื่อมตารางเวลา",
        warrantyViolation: false,
      };
    }
    return { severity: "NORMAL", rule: "คนละฝั่งถนน ไม่ทับซ้อนแนวหลุมขุดโดยตรง", warrantyViolation: false };
  }

  if (relation === "UNKNOWN") {
    const risky = warranty !== "NO" || gap === null || gap <= HIGH_GAP_MONTHS;
    return {
      severity: risky ? "HIGH" : "NORMAL",
      rule: "เอกสารไม่ระบุฝั่งถนนของแผนงานใหม่ จึงยังตัดสินว่าทับซ้อนโดยตรงไม่ได้ ต้องตรวจสอบกับผู้ยื่น",
      warrantyViolation: false,
    };
  }

  // relation === "SAME"
  if (warranty === "YES") {
    return {
      severity: "CRITICAL",
      rule: `ผ่าถนนในระยะค้ำประกันสัญญา (ถึง ${project.warrantyExpiresMonth ?? "ไม่ทราบเดือน"})`,
      warrantyViolation: true,
    };
  }
  if (warranty === "UNKNOWN") {
    return {
      severity: "HIGH",
      rule: "ถนนช่วงนี้อยู่ในระยะค้ำประกันสัญญา แต่เอกสารไม่ระบุช่วงเวลาขุด จึงต้องตรวจสอบก่อนอนุญาต",
      warrantyViolation: false,
    };
  }
  if (!direct) {
    return { severity: "NORMAL", rule: `ทับซ้อนฝั่งเดียวกันน้อยกว่า ${DIRECT_OVERLAP_MIN_METERS} เมตร`, warrantyViolation: false };
  }
  if (gap === null) {
    return { severity: "HIGH", rule: "ทับซ้อนฝั่งเดียวกัน แต่ไม่ทราบช่วงเวลา จึงยังไม่ตัดสินเป็นวิกฤต", warrantyViolation: false };
  }
  if (gap <= CRITICAL_GAP_MONTHS) {
    return { severity: "CRITICAL", rule: `ขุดซ้ำฝั่งเดียวกัน${gapText} (ไม่เกิน ${CRITICAL_GAP_MONTHS} เดือน) ต้องขุดร่วมกัน (Joint Trenching)`, warrantyViolation: false };
  }
  if (gap <= HIGH_GAP_MONTHS) {
    return { severity: "HIGH", rule: `ขุดซ้ำฝั่งเดียวกัน${gapText} (6-12 เดือน) ต้องปรับตารางเวลาหรือประสานข้ามหน่วยงาน`, warrantyViolation: false };
  }
  return { severity: "NORMAL", rule: `ทับซ้อนฝั่งเดียวกันแต่${gapText} (เกิน ${HIGH_GAP_MONTHS} เดือน)`, warrantyViolation: false };
}

/** Merges kilometer segments and returns their total length in meters. */
export function mergedLengthMeters(segments: { start: number; end: number }[]): number {
  const sorted = segments
    .filter((s) => s.end > s.start)
    .map((s) => ({ ...s }))
    .sort((a, b) => a.start - b.start);
  let total = 0;
  let current: { start: number; end: number } | null = null;
  for (const segment of sorted) {
    if (!current || segment.start > current.end) {
      if (current) total += current.end - current.start;
      current = segment;
    } else {
      current.end = Math.max(current.end, segment.end);
    }
  }
  if (current) total += current.end - current.start;
  return Number((total * 1000).toFixed(3));
}

/** domain-rules.md section 4: overlap x trench width x repair price per sqm, plus the avoided traffic-management cost. */
export function computeSavings(
  overlapMetersTotal: number,
  surfaceType: "ASPHALT" | "CONCRETE" | null,
  costs: ReferenceCosts,
): { savingsEstimateTHB: number; savingsInputs: SavingsInputs } | null {
  if (overlapMetersTotal <= 0) return null;
  const surface = surfaceType ?? "ASPHALT";
  const costPerSqm = surface === "CONCRETE" ? costs.concretePerSqm : costs.asphaltPerSqm;
  const repairCostTHB = overlapMetersTotal * costs.trenchWidthMeters * costPerSqm;
  const trafficManagementTHB = (overlapMetersTotal / 1000) * costs.trafficManagementPerKm;
  return {
    savingsEstimateTHB: Math.round(repairCostTHB + trafficManagementTHB),
    savingsInputs: {
      overlapMeters: overlapMetersTotal,
      trenchWidthMeters: costs.trenchWidthMeters,
      costPerSqm,
      surface,
      surfaceAssumed: surfaceType === null,
      repairCostTHB: Math.round(repairCostTHB),
      trafficManagementTHB: Math.round(trafficManagementTHB),
    },
  };
}

export function analyzeConflicts(plan: PlanFacts, existing: ExistingProject[], costs: ReferenceCosts): ConflictAnalysis {
  const planKmStart = Math.min(plan.kmStart, plan.kmEnd);
  const planKmEnd = Math.max(plan.kmStart, plan.kmEnd);
  const planMonths = planInterval(plan.period);

  const conflicts: ConflictEntry[] = [];
  const severities: Severity[] = [];
  const jointSegments: { start: number; end: number }[] = [];
  const involved = new Set<string>();

  for (const project of existing) {
    const overlap = overlapMeters(planKmStart, planKmEnd, project.kmStart, project.kmEnd);
    if (overlap <= 0) continue;

    const relation = sideRelation(plan.roadSide, project.roadSide);
    const gap = gapMonths(planMonths, projectInterval(project));
    const warranty = warrantyStatus(project, planMonths);
    const result = classify(relation, overlap, gap, warranty, project);

    conflicts.push({
      otherProjectId: project.projectId,
      otherAgency: project.agency,
      otherTitle: project.title,
      overlapMeters: overlap,
      gapMonths: gap,
      sideRelation: relation,
      isDirectSpatialOverlap: relation === "SAME" && overlap >= DIRECT_OVERLAP_MIN_METERS,
      isWarrantyViolation: result.warrantyViolation,
      ruleApplied: result.rule,
      bottleneckWarning: result.bottleneck,
    });
    severities.push(result.severity);

    if (RANK[result.severity] >= RANK.HIGH) involved.add(project.agency);
    if (relation === "SAME" && overlap >= DIRECT_OVERLAP_MIN_METERS && RANK[result.severity] >= RANK.HIGH) {
      jointSegments.push({ start: Math.max(planKmStart, project.kmStart), end: Math.min(planKmEnd, project.kmEnd) });
    }
  }

  // Flags read from the document by the AI
  let level: Severity = severities.reduce<Severity>(worst, "NORMAL");
  let triggers = severities.filter((s) => RANK[s] >= RANK.HIGH).length;

  const pttRedLine = plan.overlapsPttGasPipeline && (plan.excavationDepthMeters === null || plan.excavationDepthMeters > PTT_DEPTH_THRESHOLD_METERS);
  if (pttRedLine) {
    level = worst(level, "CRITICAL");
    triggers++;
  }
  if (plan.overlapsMrtaStructure) {
    level = worst(level, "CRITICAL");
    triggers++;
  }
  let jurisdictionAlert: string | undefined;
  if (plan.roadOwnerIfNotBma) {
    level = worst(level, "HIGH");
    triggers++;
    jurisdictionAlert = `ถนนช่วงนี้อยู่ในเขตทางของ ${plan.roadOwnerIfNotBma} ไม่ใช่ กทม. ต้องทำหนังสือประสานข้ามหน่วยงานก่อนอนุญาต`;
  }

  const base = conflicts.length === 0 ? LEVEL_BASE[level] : level === "NORMAL" ? 25 : LEVEL_BASE[level];
  const score = Math.min(LEVEL_MAX[level], base + 5 * Math.max(0, triggers - 1));

  const directOverlapMeters = mergedLengthMeters(jointSegments);
  const savings = computeSavings(directOverlapMeters, plan.surfaceType, costs);

  return {
    level,
    score,
    conflicts,
    savingsEstimateTHB: savings?.savingsEstimateTHB ?? 0,
    savingsInputs: savings?.savingsInputs,
    directOverlapMeters,
    pttMarkingRequired: pttRedLine,
    jurisdictionAlert,
    involvedAgencies: [...involved],
  };
}
