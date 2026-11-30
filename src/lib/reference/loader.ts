import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { normalizeForMatch } from "@/lib/text/matchText";
import type {
  ExistingProject,
  LandmarkKm,
  ProjectRoadSide,
  ReferenceCosts,
  RegisteredRoadRecord,
  Stage2Result,
  WarrantyRegistryRow,
} from "@/types/contract";
import { normalizeHeader, parseCsv, rowsToRecords } from "./csv";
import { parseThaiDateRange, parseThaiDateToMonth } from "./thaiDate";

/**
 * Reference_Loader. Reads the static files in src/data/reference/.
 * Nothing here calls the AI, and nothing here invents data: when a file is
 * missing or unreadable the result is empty and the file name is reported.
 */

export const REFERENCE_FILES = {
  corridors: "bkk-road-corridors.json",
  districts: "bkk-50-districts.json",
  warranty: "01-bma-road-under-warranty.csv",
  mainRoads: "04-bma-yota-registered-roads-2026-11.csv",
  soiRoads: "05-bma-district-registered-roads-2026-11.csv",
} as const;

export const DEFAULT_REFERENCE_DIR = path.join(process.cwd(), "src", "data", "reference");

/** Most registered-road rows passed on to the AI prompt. The full count is reported separately. */
export const MAX_REGISTERED_ROADS = 40;

export interface LoadResult<T> {
  data: T;
  /** Names of files that were missing or could not be read. */
  missingFiles: string[];
  /** Thai notes about skipped records. */
  warnings: string[];
}

export interface CorridorRecord {
  canonicalRoadId: string;
  roadNameStandard: string;
  aliases: string[];
  districts: string[];
  landmarksChainKm: LandmarkKm[];
  existingProjects: ExistingProject[];
}

// ---------------------------------------------------------------------------
// File reading with a small cache that is dropped when the file changes
// ---------------------------------------------------------------------------

const parsedCache = new Map<string, { mtimeMs: number; size: number; value: unknown }>();

/** Returns the parsed content of a reference file, or null if it is missing or the parser rejects it. */
function readParsed<T>(dir: string, fileName: string, parse: (text: string) => T | null): T | null {
  const fullPath = path.join(dir, fileName);
  try {
    const stat = statSync(fullPath);
    const hit = parsedCache.get(fullPath);
    if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit.value as T;
    const value = parse(readFileSync(fullPath, "utf8"));
    if (value === null) {
      parsedCache.delete(fullPath);
      return null;
    }
    parsedCache.set(fullPath, { mtimeMs: stat.mtimeMs, size: stat.size, value });
    return value;
  } catch {
    parsedCache.delete(fullPath);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Text matching helpers
// ---------------------------------------------------------------------------

const HAS_THAI = /[\u0E00-\u0E7F]/;

/** Name forms of a road that can appear in the registries (standard name, aliases, without the ถนน / ถ. prefix). */
export function roadNameVariants(corridor: Pick<CorridorRecord, "roadNameStandard" | "aliases">): string[] {
  const variants = new Set<string>();
  for (const raw of [corridor.roadNameStandard, ...corridor.aliases]) {
    const normalized = normalizeForMatch(raw);
    for (const form of [normalized, normalized.replace(/^ถนน/, "").replace(/^ถ\./, "")]) {
      if (form.length >= 4 && HAS_THAI.test(form)) variants.add(form);
    }
  }
  return [...variants];
}

function matchesAnyVariant(text: string, variants: string[]): boolean {
  const normalized = normalizeForMatch(text);
  return variants.some((variant) => normalized.includes(variant));
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function toNumberOrNull(text: string): number | null {
  const cleaned = text.replace(/[^\d.]/g, "");
  if (cleaned === "") return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

// ---------------------------------------------------------------------------
// Corridors (bkk-road-corridors.json)
// ---------------------------------------------------------------------------

/** Maps the side names used in the data files to the contract values. Unknown values return null. */
export function normalizeProjectSide(value: unknown): ProjectRoadSide | null {
  const side = String(value ?? "").trim().toUpperCase();
  if (side === "ODD" || side === "ODD_SOI_SIDE") return "ODD";
  if (side === "EVEN" || side === "EVEN_SOI_SIDE") return "EVEN";
  if (side === "BOTH_SIDES" || side === "BOTH") return "BOTH_SIDES";
  if (side === "CENTRAL" || side === "CENTRAL_CARRIAGEWAY") return "CENTRAL";
  return null;
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function optionalMonth(value: unknown): string | undefined {
  return typeof value === "string" && MONTH_PATTERN.test(value) ? value : undefined;
}

/** Drops source remarks such as "(ข้อมูลจริงจาก data.bangkok.go.th)" that the data file appends to agency names. */
export function cleanAgencyName(name: string): string {
  return name.replace(/\s*\((?:ข้อมูลจริงจาก|ข้อมูลจำลอง)[^)]*\)/g, "").trim();
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

interface CorridorParseResult {
  corridors: CorridorRecord[];
  warnings: string[];
}

function parseCorridors(text: string): CorridorParseResult | null {
  const json = JSON.parse(text) as { corridors?: unknown };
  if (!json || !Array.isArray(json.corridors)) return null;

  const warnings: string[] = [];
  const corridors: CorridorRecord[] = [];

  for (const raw of json.corridors as Record<string, unknown>[]) {
    if (typeof raw?.canonicalRoadId !== "string" || typeof raw.roadNameStandard !== "string") continue;
    const id = raw.canonicalRoadId;

    const landmarksChainKm: LandmarkKm[] = [];
    for (const landmark of Array.isArray(raw.landmarksKm) ? (raw.landmarksKm as Record<string, unknown>[]) : []) {
      if (isFiniteNumber(landmark?.km) && isFiniteNumber(landmark.lat) && isFiniteNumber(landmark.lng) && typeof landmark.name === "string") {
        landmarksChainKm.push({ km: landmark.km, lat: landmark.lat, lng: landmark.lng, name: landmark.name });
      } else {
        warnings.push(`ข้ามจุดสังเกตที่ข้อมูลไม่ครบของถนน ${id}`);
      }
    }
    landmarksChainKm.sort((a, b) => a.km - b.km);

    const existingProjects: ExistingProject[] = [];
    for (const work of Array.isArray(raw.existingAndPlannedWorks) ? (raw.existingAndPlannedWorks as Record<string, unknown>[]) : []) {
      const side = normalizeProjectSide(work?.roadSide);
      if (
        typeof work?.projectId !== "string" ||
        !isFiniteNumber(work.kmStart) ||
        !isFiniteNumber(work.kmEnd) ||
        work.kmStart > work.kmEnd ||
        side === null
      ) {
        warnings.push(`ข้ามโครงการที่ข้อมูลตำแหน่งหรือฝั่งถนนไม่ถูกต้อง (${String(work?.projectId ?? "ไม่ทราบรหัส")}) ของถนน ${id}`);
        continue;
      }
      existingProjects.push({
        projectId: work.projectId,
        agency: cleanAgencyName(String(work.agency ?? "")),
        title: String(work.title ?? ""),
        kmStart: work.kmStart,
        kmEnd: work.kmEnd,
        roadSide: side,
        status: String(work.status ?? ""),
        startMonth: optionalMonth(work.startMonth),
        endMonth: optionalMonth(work.endMonth),
        completedMonth: optionalMonth(work.completedMonth),
        warrantyExpiresMonth: optionalMonth(work.warrantyExpiresMonth),
        budgetTHB: isFiniteNumber(work.budgetTHB) ? work.budgetTHB : undefined,
      });
    }

    corridors.push({
      canonicalRoadId: id,
      roadNameStandard: raw.roadNameStandard,
      aliases: Array.isArray(raw.aliases) ? raw.aliases.filter((a): a is string => typeof a === "string") : [],
      districts: Array.isArray(raw.districts) ? raw.districts.filter((d): d is string => typeof d === "string") : [],
      landmarksChainKm,
      existingProjects,
    });
  }
  return { corridors, warnings };
}

export function loadCorridors(dir: string = DEFAULT_REFERENCE_DIR): LoadResult<CorridorRecord[]> {
  const parsed = readParsed(dir, REFERENCE_FILES.corridors, parseCorridors);
  if (!parsed) return { data: [], missingFiles: [REFERENCE_FILES.corridors], warnings: [] };
  return { data: parsed.corridors, missingFiles: [], warnings: parsed.warnings };
}

/** Finds one corridor by its canonicalRoadId. Returns null data when the road is not in the file. */
export function loadCorridor(canonicalRoadId: string, dir: string = DEFAULT_REFERENCE_DIR): LoadResult<CorridorRecord | null> {
  const all = loadCorridors(dir);
  return { ...all, data: all.data.find((c) => c.canonicalRoadId === canonicalRoadId) ?? null };
}

// ---------------------------------------------------------------------------
// Warranty registry (01-bma-road-under-warranty.csv)
// ---------------------------------------------------------------------------

const WARRANTY_HEADERS = ["road name", "Project name", "start", "end", "district", "Length (m)", "Finished date", "Warranty Period"];

interface WarrantyParseResult {
  rows: WarrantyRegistryRow[];
  warnings: string[];
}

function parseWarrantyCsv(text: string): WarrantyParseResult | null {
  const { headers, records } = rowsToRecords(parseCsv(text));
  if (WARRANTY_HEADERS.some((h) => !headers.includes(normalizeHeader(h)))) return null;

  const rows: WarrantyRegistryRow[] = [];
  const warnings: string[] = [];
  for (const record of records) {
    const roadName = cleanText(record["road name"]);
    if (roadName === "") continue;
    const finishedMonth = parseThaiDateToMonth(record["Finished date"]);
    const range = parseThaiDateRange(record["Warranty Period"]);
    if (finishedMonth === null || range.startMonth === null || range.endMonth === null) {
      warnings.push(`อ่านวันที่ค้ำประกันสัญญาไม่ครบของ "${roadName}"`);
    }
    rows.push({
      roadName,
      projectName: cleanText(record["Project name"]),
      start: cleanText(record["start"]),
      end: cleanText(record["end"]),
      district: cleanText(record["district"]),
      lengthMeters: toNumberOrNull(record["Length (m)"]),
      finishedMonth,
      warrantyStartMonth: range.startMonth,
      warrantyEndMonth: range.endMonth,
    });
  }
  return { rows, warnings };
}

export function loadWarrantyRegistry(dir: string = DEFAULT_REFERENCE_DIR): LoadResult<WarrantyRegistryRow[]> {
  const parsed = readParsed(dir, REFERENCE_FILES.warranty, parseWarrantyCsv);
  if (!parsed) return { data: [], missingFiles: [REFERENCE_FILES.warranty], warnings: [] };
  return { data: parsed.rows, missingFiles: [], warnings: parsed.warnings };
}

// ---------------------------------------------------------------------------
// Registered roads (04 main roads, 05 soi)
// ---------------------------------------------------------------------------

const REGISTERED_HEADERS = ["ประเภท", "ชื่อสายทาง", "จาก", "ถึง", "กว้าง (ม.)", "ยาว (กม.)", "พื้นที่เขต", "ลงทะเบียนเมื่อ", "หน่วยงาน"];

function parseRegisteredCsv(text: string): RegisteredRoadRecord[] | null {
  const { headers, records } = rowsToRecords(parseCsv(text));
  if (REGISTERED_HEADERS.some((h) => !headers.includes(h))) return null;
  return records
    .filter((r) => r["ชื่อสายทาง"] !== "")
    .map((r) => ({
      roadType: r["ประเภท"],
      name: cleanText(r["ชื่อสายทาง"]),
      from: cleanText(r["จาก"]),
      to: cleanText(r["ถึง"]),
      widthText: r["กว้าง (ม.)"],
      lengthKm: toNumberOrNull(r["ยาว (กม.)"]),
      district: cleanText(r["พื้นที่เขต"]),
      registeredOn: r["ลงทะเบียนเมื่อ"],
      ownerAgency: r["หน่วยงาน"],
    }));
}

/** Main roads (04) followed by soi (05). Either file may be missing; the other is still returned. */
export function loadRegisteredRoads(dir: string = DEFAULT_REFERENCE_DIR): LoadResult<RegisteredRoadRecord[]> {
  const data: RegisteredRoadRecord[] = [];
  const missingFiles: string[] = [];
  for (const fileName of [REFERENCE_FILES.mainRoads, REFERENCE_FILES.soiRoads]) {
    const rows = readParsed(dir, fileName, parseRegisteredCsv);
    if (rows) data.push(...rows);
    else missingFiles.push(fileName);
  }
  return { data, missingFiles, warnings: [] };
}

// ---------------------------------------------------------------------------
// Districts (bkk-50-districts.json)
// ---------------------------------------------------------------------------

function parseDistrictNames(text: string): string[] | null {
  const json = JSON.parse(text) as { districts?: { nameTH?: unknown }[] };
  if (!json || !Array.isArray(json.districts)) return null;
  return json.districts.map((d) => d?.nameTH).filter((n): n is string => typeof n === "string");
}

export function loadDistrictNames(dir: string = DEFAULT_REFERENCE_DIR): LoadResult<string[]> {
  const names = readParsed(dir, REFERENCE_FILES.districts, parseDistrictNames);
  if (!names) return { data: [], missingFiles: [REFERENCE_FILES.districts], warnings: [] };
  return { data: names, missingFiles: [], warnings: [] };
}

/**
 * Removes the word "เขต" and matches the name against the 50 districts.
 * Returns null when the name is empty or is not a Bangkok district.
 * If the district file is unavailable, the cleaned name is returned unchecked.
 */
export function resolveDistrict(input: string | null, knownDistricts: string[]): string | null {
  if (!input) return null;
  const cleaned = cleanText(input).replace(/^เขต\s*/, "");
  if (cleaned === "") return null;
  if (knownDistricts.length === 0) return cleaned;
  return knownDistricts.includes(cleaned) ? cleaned : null;
}

// ---------------------------------------------------------------------------
// Repair costs (domain-rules.md section 4)
// ---------------------------------------------------------------------------

export function loadRepairCosts(): ReferenceCosts {
  return { asphaltPerSqm: 650, concretePerSqm: 1200, trafficManagementPerKm: 150000, trenchWidthMeters: 2.5 };
}

// ---------------------------------------------------------------------------
// Stage 2 entry point
// ---------------------------------------------------------------------------

export interface ReferenceQuery {
  canonicalRoadId: string | null;
  district: string | null;
}

/**
 * Builds the Stage 2 result for one road. Deterministic: same files and query, same result.
 * An unknown road gives empty lists (never substitute landmarks).
 */
export function retrieveReference(query: ReferenceQuery, dir: string = DEFAULT_REFERENCE_DIR): Stage2Result {
  const missing = new Set<string>();
  const warnings: string[] = [];
  const collect = (r: LoadResult<unknown>) => {
    r.missingFiles.forEach((f) => missing.add(f));
    warnings.push(...r.warnings);
  };

  const corridors = loadCorridors(dir);
  collect(corridors);
  const districtNames = loadDistrictNames(dir);
  collect(districtNames);
  const warranty = loadWarrantyRegistry(dir);
  collect(warranty);
  const registered = loadRegisteredRoads(dir);
  collect(registered);

  const corridor = query.canonicalRoadId
    ? (corridors.data.find((c) => c.canonicalRoadId === query.canonicalRoadId) ?? null)
    : null;
  if (query.canonicalRoadId && !corridor && corridors.missingFiles.length === 0) {
    warnings.push(`ไม่พบถนน ${query.canonicalRoadId} ในข้อมูลอ้างอิง`);
  }

  const district = resolveDistrict(query.district, districtNames.data);
  if (query.district && !district && districtNames.missingFiles.length === 0) {
    warnings.push(`ไม่รู้จักเขต "${query.district}" จึงไม่ใช้เขตกรองข้อมูล`);
  }

  let warrantyRegistryRows: WarrantyRegistryRow[] = [];
  let registeredAll: RegisteredRoadRecord[] = [];
  if (corridor) {
    const variants = roadNameVariants(corridor);
    const allowedDistricts = new Set([...corridor.districts, ...(district ? [district] : [])]);

    warrantyRegistryRows = warranty.data.filter(
      (row) => allowedDistricts.has(row.district) && matchesAnyVariant(`${row.roadName} ${row.projectName}`, variants),
    );
    registeredAll = registered.data.filter((row) => {
      const districtOk = district ? row.district === district : allowedDistricts.has(row.district);
      return districtOk && matchesAnyVariant(row.name, variants);
    });
  }

  const existingProjects = corridor?.existingProjects ?? [];
  return {
    landmarksChainKm: corridor?.landmarksChainKm ?? [],
    existingProjects,
    warrantyRecordsMatched: existingProjects.filter((p) => p.status === "COMPLETED_UNDER_WARRANTY" || p.warrantyExpiresMonth !== undefined),
    referenceCosts: loadRepairCosts(),
    warrantyRegistryRows,
    registeredRoads: registeredAll.slice(0, MAX_REGISTERED_ROADS),
    registeredRoadsTotal: registeredAll.length,
    missingReferenceFiles: [...missing],
    warnings,
  };
}
