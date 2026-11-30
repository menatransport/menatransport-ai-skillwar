/**
 * Single source of truth for every data shape that crosses a module boundary.
 * All API routes, AI modules, data modules and UI components import from here.
 * Do not re-declare these types elsewhere.
 */

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------

export type ConflictLevel = "CRITICAL" | "HIGH" | "NORMAL" | "NEEDS_CLARIFICATION";

export type StageStatus = "waiting" | "running" | "completed" | "failed" | "skipped";

export type StageName =
  | "extractAndNormalizePlan"
  | "retrieveCorridorAndProjects"
  | "analyzeConflictAndSynthesizeOrder"
  | "applyPostProcessGuardrails";

/** Fixed execution order of the four pipeline stages. */
export const STAGE_ORDER: readonly StageName[] = [
  "extractAndNormalizePlan",
  "retrieveCorridorAndProjects",
  "analyzeConflictAndSynthesizeOrder",
  "applyPostProcessGuardrails",
] as const;

/** Agency groups from domain-rules.md section 1 (BMA is split into three bodies). */
export type AgencyGroup =
  | "BMA_PUBLIC_WORKS"
  | "BMA_DRAINAGE"
  | "BMA_DISTRICT_OFFICE"
  | "MEA"
  | "MWA"
  | "TELECOM"
  | "MRTA"
  | "PTT"
  | "HIGHWAYS_GROUP"
  /** Agency that does not fit the groups above (for example a private contractor). */
  | "OTHER";

export type RoadSide = "ODD" | "EVEN" | "BOTH_SIDES" | "CENTRAL" | "UNKNOWN";

/** Side of an already-known project. UNKNOWN is not allowed for reference records. */
export type ProjectRoadSide = Exclude<RoadSide, "UNKNOWN">;

// ---------------------------------------------------------------------------
// Stage 1: extraction
// ---------------------------------------------------------------------------

export interface RoadLocation {
  canonicalRoadId: string | null;
  soiRange: string | null;
  landmarkStart: string | null;
  landmarkEnd: string | null;
  roadSide: RoadSide;
}

export interface ProjectPeriod {
  /** Format YYYY-MM (Gregorian). */
  startMonth: string | null;
  /** Format YYYY-MM (Gregorian). */
  endMonth: string | null;
}

export interface Stage1Result {
  isRelevant: boolean;
  roadLocation: RoadLocation;
  /** District (เขต) named in the document, without the word "เขต". Null if not stated. */
  district: string | null;
  /** 0-100 */
  extractionConfidence: number;
  agency: string;
  agencyGroup: AgencyGroup;
  projectPeriod: ProjectPeriod;
  budgetTHB: number | null;
  /** Excavation depth in meters if stated in the document (PTT rule uses 1.2 m). */
  excavationDepthMeters?: number | null;
  /** Road surface to be restored, if the document says so. Null when not stated. */
  surfaceType: "ASPHALT" | "CONCRETE" | null;
  /** Thai numerals converted to Arabic. Used for AI calls only, never for UI preview. */
  rawNormalizedText: string;
}

// ---------------------------------------------------------------------------
// Stage 2: retrieval (deterministic)
// ---------------------------------------------------------------------------

export interface LandmarkKm {
  km: number;
  lat: number;
  lng: number;
  name: string;
}

export interface ExistingProject {
  projectId: string;
  agency: string;
  title: string;
  kmStart: number;
  kmEnd: number;
  roadSide: ProjectRoadSide;
  status: string;
  /** Format YYYY-MM (Gregorian). Planned or active works. */
  startMonth?: string;
  /** Format YYYY-MM (Gregorian). Planned or active works. */
  endMonth?: string;
  /** Format YYYY-MM (Gregorian). */
  completedMonth?: string;
  /** Format YYYY-MM (Gregorian). */
  warrantyExpiresMonth?: string;
  budgetTHB?: number;
}

export interface ReferenceCosts {
  asphaltPerSqm: number;
  concretePerSqm: number;
  trafficManagementPerKm: number;
  /** Average excavation width used in the savings formula. */
  trenchWidthMeters: number;
}

/** One row of 01-bma-road-under-warranty.csv. Has no kilometer position. */
export interface WarrantyRegistryRow {
  roadName: string;
  projectName: string;
  start: string;
  end: string;
  district: string;
  lengthMeters: number | null;
  /** YYYY-MM (Gregorian). Null when the date could not be read. */
  finishedMonth: string | null;
  warrantyStartMonth: string | null;
  warrantyEndMonth: string | null;
}

/** One row of the registered-road CSVs (04 main roads by สนย., 05 soi by district offices). */
export interface RegisteredRoadRecord {
  roadType: string;
  name: string;
  from: string;
  to: string;
  widthText: string;
  lengthKm: number | null;
  district: string;
  registeredOn: string;
  /** Owning BMA body, e.g. สนย. or สนข. */
  ownerAgency: string;
}

export interface Stage2Result {
  landmarksChainKm: LandmarkKm[];
  existingProjects: ExistingProject[];
  warrantyRecordsMatched: ExistingProject[];
  referenceCosts: ReferenceCosts;
  /** Rows of the warranty-road CSV that match the road and district. */
  warrantyRegistryRows: WarrantyRegistryRow[];
  /** Registered roads and soi that match the road and district (capped for the AI prompt). */
  registeredRoads: RegisteredRoadRecord[];
  /** Number of matching registered roads before the cap. */
  registeredRoadsTotal: number;
  /** File names that were missing or unreadable. Empty when everything loaded. */
  missingReferenceFiles: string[];
  /** Thai notes about skipped or unreadable records, for the pipeline trace. */
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Stage 3: conflict analysis
// ---------------------------------------------------------------------------

export type SideRelation = "SAME" | "OPPOSITE" | "UNKNOWN";

export interface ConflictEntry {
  otherProjectId: string;
  otherAgency?: string;
  otherTitle?: string;
  overlapMeters: number;
  /** Months between the two projects. 0 when they run in the same months. Null when a date is missing. */
  gapMonths: number | null;
  sideRelation?: SideRelation;
  isDirectSpatialOverlap: boolean;
  /** True when the other project is a road still within its 24-month warranty. */
  isWarrantyViolation?: boolean;
  /** Thai text naming the rule that produced this entry. */
  ruleApplied: string;
  /** Thai text, present when opposite sides are closed in the same period. */
  bottleneckWarning?: string;
}

/** The numbers behind savingsEstimateTHB, shown next to it (Requirement 9.5). */
export interface SavingsInputs {
  /** Length of road where the excavations overlap on the same side, overlaps merged. */
  overlapMeters: number;
  trenchWidthMeters: number;
  costPerSqm: number;
  surface: "ASPHALT" | "CONCRETE";
  /** True when the document did not state the surface and asphalt was assumed. */
  surfaceAssumed: boolean;
  repairCostTHB: number;
  trafficManagementTHB: number;
}

export interface Stage3Result {
  /** 0-100 */
  conflictScore: number;
  conflictLevel: ConflictLevel;
  conflicts: ConflictEntry[];
  savingsEstimateTHB: number;
  savingsInputs?: SavingsInputs;
  /** Kilometer range of the new plan on the landmark chain. Null when it could not be placed. */
  planKmStart?: number | null;
  planKmEnd?: number | null;
  jurisdictionAlert?: string;
  pttMarkingRequired?: boolean;
  /** Thai letter draft. May be omitted. */
  jointTrenchingOrderText?: string;
}

// ---------------------------------------------------------------------------
// Pipeline trace and final result
// ---------------------------------------------------------------------------

export interface PipelineTraceRecord {
  stage: StageName;
  status: StageStatus;
  /** Non-negative milliseconds. */
  durationMs: number;
  message?: string;
}

export interface AnalysisResult {
  isRelevant: boolean;
  roadLocation: RoadLocation;
  extractionConfidence: number;
  agency: string;
  /** Null when the document is not relevant and no agency could be identified. */
  agencyGroup: AgencyGroup | null;
  conflictScore: number;
  conflictLevel: ConflictLevel;
  conflicts: ConflictEntry[];
  savingsEstimateTHB: number;
  savingsInputs?: SavingsInputs;
  planKmStart?: number | null;
  planKmEnd?: number | null;
  jurisdictionAlert?: string;
  pttMarkingRequired?: boolean;
  clarificationRequestText?: string;
  jointTrenchingOrderText?: string;
  /** Set only when isRelevant is false. */
  notRelevantMessage?: string;
  /** Open extension point for requirements announced later. */
  extensions?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// API shapes
// ---------------------------------------------------------------------------

export type SupportedMimeType =
  | "application/pdf"
  | "image/png"
  | "image/jpeg"
  | "image/webp";

export interface AnalyzeRequestBody {
  text?: string;
  file?: { mimeType: SupportedMimeType; base64: string };
}

export interface AnalyzeApiResponse {
  caseId: string;
  result: AnalysisResult;
  pipelineTrace: PipelineTraceRecord[];
}

export interface ApiErrorResponse {
  errorCode: string;
  /** Polite Thai message. Never contains a stack trace. */
  message: string;
  /** Present when a pipeline failed part-way, so the UI can show stage progress. */
  pipelineTrace?: PipelineTraceRecord[];
}

// ---------------------------------------------------------------------------
// Case store
// ---------------------------------------------------------------------------

export interface CaseRecord {
  caseId: string;
  /** ISO 8601 */
  createdAt: string;
  /** PDPA-masked plan text. */
  planText: string;
  result: AnalysisResult;
  pipelineTrace: PipelineTraceRecord[];
}

export interface CaseSummary {
  caseId: string;
  createdAt: string;
  /** False for documents that were not roadwork plans. Ignore conflictLevel then. */
  isRelevant: boolean;
  conflictLevel: ConflictLevel;
}

export interface CaseListResponse {
  cases: CaseSummary[];
  /** Thai warning, e.g. when runtime-cases.json was unreadable. */
  warning?: string;
}

// ---------------------------------------------------------------------------
// Service health (GET /api/health)
// ---------------------------------------------------------------------------

/** Names only. Never put credential values in this response. */
export interface HealthResponse {
  ocr: { status: "ready" | "unavailable"; latencyMs?: number };
  ai: { provider: string; configured: boolean; missingEnvVars: string[] };
  referenceFiles: { missing: string[] };
}

// ---------------------------------------------------------------------------
// Shared limits
// ---------------------------------------------------------------------------

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const SUPPORTED_MIME_TYPES: readonly SupportedMimeType[] = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
