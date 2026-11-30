/**
 * Map geometry from static reference data only (src/data/reference/bkk-road-corridors.json).
 * Nothing here is an analysis result: the AI decides which road and which existing projects
 * a case touches; this module only turns those ids into coordinates.
 */
import corridorsData from "@/data/reference/bkk-road-corridors.json";
import type { AgencyGroup } from "@/types/contract";

export type LngLat = [number, number];

export interface CorridorGeo {
  id: string;
  name: string;
  districts: string[];
  /** Landmarks sorted by km */
  points: { km: number; lng: number; lat: number }[];
}

export interface ProjectGeo {
  projectId: string;
  title: string;
  agency: string;
  agencyGroup: AgencyGroup | null;
  corridorId: string;
  line: LngLat[];
}

const CORRIDORS = new Map<string, CorridorGeo>();
const PROJECTS = new Map<string, ProjectGeo>();

/** Agency group of a reference project, from its id prefix or agency name. Display colour only. */
function agencyGroupOf(projectId: string, agency: string): AgencyGroup | null {
  const id = projectId.toUpperCase();
  const text = agency;
  if (id.startsWith("MEA") || text.includes("ไฟฟ้า")) return "MEA";
  if (id.startsWith("MWA") || text.includes("ประปา")) return "MWA";
  if (id.startsWith("PTT") || text.includes("ปตท")) return "PTT";
  if (id.startsWith("MRTA") || text.includes("รฟม") || text.includes("รถไฟฟ้า")) return "MRTA";
  if (/^(NT|TRUE|AIS|TELECOM|NBTC)/.test(id) || text.includes("สื่อสาร") || text.includes("โทรคมนาคม")) return "TELECOM";
  if (/^(DOH|DRR|EXAT)/.test(id) || text.includes("ทางหลวง") || text.includes("ทางพิเศษ")) return "HIGHWAYS_GROUP";
  if (id.startsWith("BMA-DDS") || text.includes("ระบายน้ำ")) return "BMA_DRAINAGE";
  if (text.includes("สำนักงานเขต")) return "BMA_DISTRICT_OFFICE";
  if (id.startsWith("BMA") || text.includes("กทม")) return "BMA_PUBLIC_WORKS";
  return null;
}

for (const c of corridorsData.corridors) {
  const points = [...c.landmarksKm]
    .filter((p) => Number.isFinite(p.km) && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    .sort((a, b) => a.km - b.km)
    .map((p) => ({ km: p.km, lng: p.lng, lat: p.lat }));
  const corridor: CorridorGeo = { id: c.canonicalRoadId, name: c.roadNameStandard, districts: c.districts, points };
  CORRIDORS.set(c.canonicalRoadId, corridor);
  for (const w of c.existingAndPlannedWorks) {
    PROJECTS.set(w.projectId, {
      projectId: w.projectId,
      title: w.title,
      agency: w.agency,
      agencyGroup: agencyGroupOf(w.projectId, w.agency),
      corridorId: c.canonicalRoadId,
      line: lineBetween(corridor, w.kmStart, w.kmEnd),
    });
  }
}

export function getCorridor(canonicalRoadId: string | null | undefined): CorridorGeo | null {
  if (!canonicalRoadId) return null;
  const c = CORRIDORS.get(canonicalRoadId);
  return c && c.points.length >= 2 ? c : null;
}

export function getProject(projectId: string): ProjectGeo | null {
  const p = PROJECTS.get(projectId);
  return p && p.line.length >= 2 ? p : null;
}

function lerp(a: { km: number; lng: number; lat: number }, b: { km: number; lng: number; lat: number }, km: number): LngLat {
  const t = b.km === a.km ? 0 : (km - a.km) / (b.km - a.km);
  return [a.lng + (b.lng - a.lng) * t, a.lat + (b.lat - a.lat) * t];
}

/** Polyline along the corridor between two km marks (clamped to the corridor). */
export function lineBetween(corridor: CorridorGeo, kmStart: number, kmEnd: number): LngLat[] {
  const pts = corridor.points;
  if (pts.length < 2) return [];
  const lo = Math.max(Math.min(kmStart, kmEnd), pts[0].km);
  const hi = Math.min(Math.max(kmStart, kmEnd), pts[pts.length - 1].km);
  if (!(hi > lo)) return [];
  const out: LngLat[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (b.km < lo || a.km > hi) continue;
    if (out.length === 0) out.push(lerp(a, b, Math.max(lo, a.km)));
    out.push(lerp(a, b, Math.min(hi, b.km)));
  }
  return out;
}

export function fullLine(corridor: CorridorGeo): LngLat[] {
  return corridor.points.map((p) => [p.lng, p.lat] as LngLat);
}

/** Point at a fraction (0..1) of a polyline's length. */
export function pointAlong(line: LngLat[], fraction: number): LngLat {
  if (line.length === 1) return line[0];
  const seg = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  const total = seg.reduce((s, d) => s + d, 0);
  let target = total * Math.min(1, Math.max(0, fraction));
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i] || i === seg.length - 1) {
      const t = seg[i] === 0 ? 0 : Math.min(1, target / seg[i]);
      return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t];
    }
    target -= seg[i];
  }
  return line[line.length - 1];
}

export function bboxOf(lines: LngLat[][]): [LngLat, LngLat] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const line of lines) {
    for (const [x, y] of line) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return Number.isFinite(minX) ? [[minX, minY], [maxX, maxY]] : null;
}

/** Short road label for map pills: "ถนนพระรามที่ 9" -> "ถ.พระรามที่ 9" */
export function shortRoadName(name: string): string {
  return name.startsWith("ถนน") ? `ถ.${name.slice(3)}` : name;
}
