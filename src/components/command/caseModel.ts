/**
 * View model for the Command map. Everything is derived from CaseRecords returned by the API
 * plus static corridor geometry; nothing is stored or invented here.
 */
import type { AgencyGroup, AnalysisResult, CaseRecord, ConflictLevel } from "@/types/contract";
import { AGENCY_GROUP_TH, roadDisplayName } from "@/components/uiLabels";
import {
  fullLine,
  getCorridor,
  getProject,
  pointAlong,
  shortRoadName,
  type CorridorGeo,
  type LngLat,
} from "@/components/map/caseGeometry";
import type { MapCase } from "@/components/map/BangkokRoadMap";

export type CaseLoadStatus = "loading" | "ready" | "error";

/** One row of GET /api/cases, plus the detail record once GET /api/cases/[id] answers. */
export interface CaseEntry {
  caseId: string;
  createdAt: string;
  conflictLevel: ConflictLevel;
  status: CaseLoadStatus;
  record: CaseRecord | null;
}

export interface CommandCase {
  caseId: string;
  createdAt: string;
  record: CaseRecord;
  result: AnalysisResult;
  /** 1-based rank by conflictScore, shared by the strip, the card and the map pill */
  number: number;
  roadName: string;
  corridor: CorridorGeo | null;
  line: LngLat[];
  conflictLines: MapCase["conflicts"];
}

export interface CaseFilters {
  /** Empty = all levels */
  levels: ConflictLevel[];
  /** Empty = all agencies */
  agencies: AgencyGroup[];
}

export const NO_FILTERS: CaseFilters = { levels: [], agencies: [] };

function score(result: AnalysisResult): number {
  return Number.isFinite(result.conflictScore) ? result.conflictScore : 0;
}

/** Relevant, loaded cases sorted by score (high first), then newest first. */
export function buildCommandCases(entries: readonly CaseEntry[]): CommandCase[] {
  const ready = entries.filter(
    (e): e is CaseEntry & { record: CaseRecord } =>
      e.status === "ready" && e.record !== null && e.record.result.isRelevant !== false,
  );
  ready.sort((a, b) => {
    const diff = score(b.record.result) - score(a.record.result);
    if (diff !== 0) return diff;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
  return ready.map((e, index) => {
    const result = e.record.result;
    const corridor = getCorridor(result.roadLocation?.canonicalRoadId);
    const conflicts = Array.isArray(result.conflicts) ? result.conflicts : [];
    const conflictLines = conflicts
      .map((entry) => getProject(entry.otherProjectId))
      .filter((p): p is NonNullable<typeof p> => p !== null)
      .map((p) => ({ projectId: p.projectId, agencyGroup: p.agencyGroup, line: p.line }));
    return {
      caseId: e.caseId,
      createdAt: e.createdAt,
      record: e.record,
      result,
      number: index + 1,
      roadName: roadDisplayName(result.roadLocation?.canonicalRoadId ?? null),
      corridor,
      line: corridor ? fullLine(corridor) : [],
      conflictLines,
    };
  });
}

export function activeFilterCount(filters: CaseFilters): number {
  return filters.levels.length + filters.agencies.length;
}

export function applyFilters(cases: readonly CommandCase[], filters: CaseFilters, query: string): CommandCase[] {
  const q = query.trim().toLowerCase();
  return cases.filter((c) => {
    if (filters.levels.length > 0 && !filters.levels.includes(c.result.conflictLevel)) return false;
    if (filters.agencies.length > 0 && (!c.result.agencyGroup || !filters.agencies.includes(c.result.agencyGroup))) return false;
    if (!q) return true;
    const loc = c.result.roadLocation;
    const haystack = [
      c.roadName,
      loc?.canonicalRoadId,
      loc?.soiRange,
      loc?.landmarkStart,
      loc?.landmarkEnd,
      c.result.agency,
      c.result.agencyGroup ? AGENCY_GROUP_TH[c.result.agencyGroup] : null,
      ...(c.corridor?.districts ?? []),
      c.caseId,
    ]
      .filter((v): v is string => typeof v === "string")
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

/** Map pills: cases on the same road are spread along it so their pills do not stack. */
export function toMapCases(cases: readonly CommandCase[]): MapCase[] {
  const perRoad = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const c of cases) if (c.corridor) perRoad.set(c.corridor.id, (perRoad.get(c.corridor.id) ?? 0) + 1);
  const out: MapCase[] = [];
  for (const c of cases) {
    if (!c.corridor || c.line.length < 2) continue;
    const n = perRoad.get(c.corridor.id) ?? 1;
    const k = seen.get(c.corridor.id) ?? 0;
    seen.set(c.corridor.id, k + 1);
    out.push({
      caseId: c.caseId,
      level: c.result.conflictLevel,
      number: c.number,
      shortRoad: shortRoadName(c.roadName),
      line: c.line,
      marker: pointAlong(c.line, (k + 1) / (n + 1)),
      conflicts: c.conflictLines,
    });
  }
  return out;
}
