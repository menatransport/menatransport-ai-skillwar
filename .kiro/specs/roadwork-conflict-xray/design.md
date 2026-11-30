# Design Document

## Overview

BKK Roadwork & Utility Conflict X-Ray is a local-only Next.js (App Router) + TypeScript + Tailwind CSS web MVP. A user submits a roadwork/utility plan (text, PDF, or image) on the **Intake View**. The `/api/analyze` route runs a strict four-stage `Orchestrator` pipeline — two AI calls (Stage 1 extraction, Stage 3 analysis) and two deterministic code stages (Stage 2 retrieval, Stage 4 guardrails) — and returns a typed `AnalysisResult` plus a `PipelineTrace`. The result is rendered on the **Command View**, including conflict severity, savings estimate, and a Thai Joint Trenching Order draft. Completed cases are persisted to a local JSON file store and can be reopened via `/api/cases`.

The design keeps strict module boundaries matching `tech.md`'s file ownership split (AI/orchestrator, data/db, UI), uses one shared contract-types file as the single source of truth, and enforces a strict no-fabricated-data policy: every AI-derived field in the output must trace back to an actual AI_Client call or deterministic computation recorded in the `PipelineTrace`.

## Architecture

```
┌─────────────────┐        POST /api/analyze        ┌─────────────────────────┐
│   Intake View    │ ───────────────────────────────▶│   Orchestrator           │
│ (src/app/page)   │                                  │ src/lib/ai/orchestrator  │
│                  │◀──────── AnalysisResult ─────────│                         │
└─────────────────┘        + PipelineTrace            │  Stage1 → Stage2 →      │
        │                                              │  Stage3 → Stage4        │
        │ GET /api/cases, /api/cases/[id]              └───────────┬─────────────┘
        ▼                                                          │
┌─────────────────┐                                     ┌──────────▼──────────┐
│  Command View    │                                     │     AI_Client        │
│ (src/components) │                                     │ src/lib/ai/client.ts │
└─────────────────┘                                     │ (Bedrock/Gemini/     │
        ▲                                                │  OpenAI/Anthropic)   │
        │                                                └──────────────────────┘
┌───────┴──────────┐                                     ┌──────────────────────┐
│    Case_Store      │                                     │  Reference_Loader     │
│ src/lib/db/        │                                     │ src/lib/reference/    │
│ data/runtime-       │                                     │ src/data/reference/   │
│ cases.json          │                                     └──────────────────────┘
└─────────────────┘
```

**Request flow for a new analysis:**
1. Intake View posts `{ text?, file? }` to `POST /api/analyze`.
2. The route calls `runPipeline(input)` in the Orchestrator.
3. Orchestrator runs Stage 1 (AI), then — if relevant — Stage 2 (deterministic), Stage 3 (AI), Stage 4 (deterministic).
4. The route saves the completed case via `Case_Store` and returns `{ result, pipelineTrace, caseId }`.
5. Command View renders the result; the user may reopen any case later via `GET /api/cases/[id]`.

## Components and Interfaces

### 1. Contract Types (`src/types/contract.ts`)

Single source of truth for every shape crossing a module boundary. All API routes and components import from here — no duplicate interface declarations.

```typescript
export type ConflictLevel = "CRITICAL" | "HIGH" | "NORMAL" | "NEEDS_CLARIFICATION";
export type StageStatus = "waiting" | "running" | "completed" | "failed" | "skipped";
export type StageName = "extractAndNormalizePlan" | "retrieveCorridorAndProjects"
  | "analyzeConflictAndSynthesizeOrder" | "applyPostProcessGuardrails";
export type AgencyGroup =
  | "BMA_PUBLIC_WORKS" | "BMA_DRAINAGE" | "BMA_DISTRICT_OFFICE"
  | "MEA" | "MWA" | "TELECOM" | "MRTA" | "PTT" | "HIGHWAYS_GROUP";

export interface RoadLocation {
  canonicalRoadId: string | null;
  soiRange: string | null;
  landmarkStart: string | null;
  landmarkEnd: string | null;
  roadSide: "ODD" | "EVEN" | "BOTH_SIDES" | "CENTRAL" | "UNKNOWN";
}

export interface Stage1Result {
  isRelevant: boolean;
  roadLocation: RoadLocation;
  extractionConfidence: number; // 0-100
  agency: string;
  agencyGroup: AgencyGroup;
  projectPeriod: { startMonth: string; endMonth: string };
  budgetTHB: number | null;
  rawNormalizedText: string; // Thai numerals converted to Arabic, used for AI calls only
}

export interface LandmarkKm { km: number; lat: number; lng: number; name: string }
export interface ExistingProject {
  projectId: string; agency: string; title: string;
  kmStart: number; kmEnd: number;
  roadSide: "ODD" | "EVEN" | "BOTH_SIDES" | "CENTRAL";
  status: string; completedMonth?: string; warrantyExpiresMonth?: string; budgetTHB?: number;
}
export interface Stage2Result {
  landmarksChainKm: LandmarkKm[];
  existingProjects: ExistingProject[];
  warrantyRecordsMatched: ExistingProject[];
  referenceCosts: { asphaltPerSqm: number; concretePerSqm: number; trafficManagementPerKm: number };
  missingReferenceFiles: string[];
}

export interface ConflictEntry {
  otherProjectId: string; overlapMeters: number; gapMonths: number;
  isDirectSpatialOverlap: boolean; ruleApplied: string; bottleneckWarning?: string;
}
export interface Stage3Result {
  conflictScore: number; conflictLevel: ConflictLevel;
  conflicts: ConflictEntry[];
  savingsEstimateTHB: number;
  jurisdictionAlert?: string;
  pttMarkingRequired?: boolean;
  jointTrenchingOrderText?: string; // Thai letter draft, may be omitted
}

export interface PipelineTraceRecord {
  stage: StageName; status: StageStatus; durationMs: number; message?: string;
}

export interface AnalysisResult {
  isRelevant: boolean;
  roadLocation: RoadLocation;
  extractionConfidence: number;
  agency: string; agencyGroup: AgencyGroup;
  conflictScore: number; conflictLevel: ConflictLevel;
  conflicts: ConflictEntry[];
  savingsEstimateTHB: number;
  jurisdictionAlert?: string;
  clarificationRequestText?: string;
  jointTrenchingOrderText?: string;
  notRelevantMessage?: string;
  extensions?: Record<string, unknown>; // Requirement 14.2 open extension point
}

export interface AnalyzeApiResponse {
  caseId: string; result: AnalysisResult; pipelineTrace: PipelineTraceRecord[];
}
export interface ApiErrorResponse { errorCode: string; message: string }

export interface CaseRecord {
  caseId: string; createdAt: string; planText: string; // PDPA-masked
  result: AnalysisResult; pipelineTrace: PipelineTraceRecord[];
}
```

### 2. AI Client Adapter (`src/lib/ai/client.ts`)

```typescript
export interface AiCallInput<T> {
  system: string; prompt: string;
  media?: { mimeType: "application/pdf" | "image/png" | "image/jpeg" | "image/webp"; base64: string }[];
  schema: z.ZodType<T>;          // sent to the provider as JSON Schema and used to check the answer
  thinking?: "low" | "medium";
}
export type AiCallResult<T> =
  | { ok: true; data: T; model: string; attempts: number; durationMs: number }
  | { ok: false; kind: "config" | "timeout" | "provider" | "invalid_output"; errorMessageTh: string; detail: string; attempts: number };
export async function callAi<T>(input: AiCallInput<T>, options?: { env?; providers? }): Promise<AiCallResult<T>>;
export function getAiConfigStatus(env?): { provider: string; configured: boolean; missingEnvVars: string[] }; // names only
```

- Reads `AI_PROVIDER` (default `gemini`), `AI_MODEL` (default `gemini-4-hydrogen`), `AI_FALLBACK_MODEL` (default `gemini-3.5-flash-lite`), `AI_TIMEOUT_MS` (default 15000), `AI_THINKING_STAGE1` / `AI_THINKING_STAGE3` and the credentials from the environment only. The Gemini SDK `@google/genai` is used; other providers are added to the `PROVIDERS` table without touching the orchestrator. This build ships Gemini only.
- Gemini 4 requires a thinking level and its default (`high`) is too slow for the 15-second limit, so Stage 1 uses `low` and Stage 3 uses `medium` unless overridden.
- Applies a timeout per attempt; on timeout, provider error, or an answer that fails validation, retries once on the fallback model; if that also fails, returns `ok: false` with a Thai message and a short `detail` (secrets removed) for logs and the command line tools.
- Validates the answer against `schema` before returning `ok: true`. This is the single implementation point for Requirements 5.12 and 7.15. The schemas (`schemas.ts`) carry no numeric bounds; out-of-range numbers are corrected by the guardrails.
- A missing credential returns a configuration error that names the variable in Thai and never contains its value. Anything that looks like a key is removed from logged text.

### 2b. Local OCR Client (`src/lib/ai/ocr.ts`)

```typescript
export type OcrResult =
  | { status: "ok"; text: string; confidencePct: number; durationMs: number; engine: string; pagesRead: number; totalPages: number }
  | { status: "no_text"; durationMs: number }   // service answered, nothing readable in the file
  | { status: "unavailable"; reason: "connection" | "timeout" | "http_error" | "bad_response" };
export async function tryLocalOpenThaiOcr(file: { mimeType: string; base64: string }): Promise<OcrResult>;
```

- Calls `POST ${OCR_SERVICE_URL}/ocr` (default `http://127.0.0.1:8080`) with `{ fileBase64, mimeType, maxPages: 3 }` and an 8-second `AbortSignal.timeout`.
- Builds `text` from the response's `pages[].textNormalizedDigits`: pages with blank text are dropped, each remaining page gets a `[หน้า N]` marker, and the service's own page-separator string is not used. Reads `avgConfidencePct`, `totalDurationMs`, `engine`, `pagesProcessed` and `totalPagesInDocument` for the rest.
- Returns `no_text` when every page is blank. Returns `unavailable` on connection refused, timeout, non-OK status, or invalid JSON. It never throws.
- `unavailable` sends Stage 1 to the multimodal fallback. `no_text` does not: the document is rejected by the relevance guard (section 2c), because a reachable OCR that finds nothing means the file is a photo or a blank page, not a plan.
- The Stage 1 trace message states the pages read out of the total when the document has more pages than were read.
- The OCR confidence does not choose the path by itself. It is used only by the relevance guard (section 2c) and recorded in the trace. The 60% extraction-confidence guardrail in Stage 4 still applies to the AI's own extraction confidence.
- Measured on the local service at port 8080: two Thai PDF plan documents returned 97% confidence in 0.55 to 0.70 seconds; an image of a coffee cup returned no text and 0% confidence in 0.23 seconds.
- The service itself is the Python FastAPI app in `services/openthai-ocr/` (OpenThai 2.2, CPU-only ONNX, about 8 MB). It runs as a separate process (`--serve --port 8080`) and is not required for the app to work.

### 2c. Relevance Guard (`src/lib/ai/relevanceGuard.ts`)

```typescript
export type RelevanceVerdict =
  | "PROCEED"                // at least one keyword: let the AI decide isRelevant
  | "REJECT_NOT_ROADWORK"    // no keyword, text is trustworthy: stop without calling the AI
  | "REJECT_NO_TEXT"         // OCR answered but found no text: stop without calling the AI
  | "FALLBACK_TO_MULTIMODAL";// no keyword but OCR confidence is low: let the AI read the file itself
export function assessRelevance(input: {
  text: string; source: "PASTED" | "OCR"; ocrConfidencePct?: number;
}): { verdict: RelevanceVerdict; matchedKeywords: string[]; messageTh?: string };
```

| Condition | Verdict |
|---|---|
| source OCR and OCR returned `no_text` (handled before this function) | `REJECT_NO_TEXT` |
| at least one keyword matched | `PROCEED` |
| no keyword, source `PASTED` | `REJECT_NOT_ROADWORK` |
| no keyword, source `OCR`, confidence 50 or higher | `REJECT_NOT_ROADWORK` |
| no keyword, source `OCR`, confidence below 50 | `FALLBACK_TO_MULTIMODAL` |

- Pure and deterministic. It matches a constant Thai keyword list (`ROADWORK_KEYWORDS`) against the text with all whitespace removed. The list covers roads and places (ถนน, ซอย, ทางเท้า, ผิวจราจร, แยก, กม.), work types (ขุด, วางท่อ, ร้อยสาย, ก่อสร้าง, ปรับปรุง, ซ่อมบำรุง, คืนผิว, ท่อระบายน้ำ), agencies (การประปา, การไฟฟ้า, รฟม., ปตท., โทรคมนาคม, ทางหลวง, สำนักงานเขต, กรุงเทพ), and official-document terms (โครงการ, งบประมาณ, ประกาศ, บันทึกข้อความ). The list is a plain array so the team can tune it without touching the logic.
- A single keyword is enough to pass. The guard only removes documents that are clearly unrelated; the AI still decides `isRelevant` for everything else, so a real plan with poor OCR spelling is not rejected by mistake.
- Before the guard, the text has control characters removed and is limited to 20,000 characters.

### 3. Orchestrator (`src/lib/ai/orchestrator.ts`)

```typescript
export async function runPipeline(input: { text?: string; file?: { mimeType: string; base64: string } }):
  Promise<{ result: AnalysisResult; pipelineTrace: PipelineTraceRecord[] }>;
```

Sequence, each step timed and pushed onto `pipelineTrace`:
1. **`extractAndNormalizePlan`** — builds the document text, then runs the relevance guard, then calls the AI at most once.
   - **Image or PDF:** call `tryLocalOpenThaiOcr`. `ok` gives the page-marked text and continues. `no_text` goes straight to rejection (`REJECT_NO_TEXT`). `unavailable` skips the guard and sends the file to `callAi` as `media` (multimodal fallback).
   - **Pasted text:** use the text directly.
   - **Guard:** run `assessRelevance` on the text. `REJECT_*` records Stage 1 as `completed` with a message naming the reason and "AI not called", pushes `skipped` for stages 2–4, and returns a result with `isRelevant: false` and the Thai message. `FALLBACK_TO_MULTIMODAL` sends the file as `media`. `PROCEED` continues.
   - **AI call:** converts Thai numerals to Arabic in a local copy of the text (the original is preserved separately for the UI preview per Requirement 15.3), builds the prompt with the road alias table from `domain-rules.md`, and calls `callAi<Stage1Result>` exactly once. The trace message records the path used (OCR or multimodal), the OCR duration, confidence and pages read out of total when OCR was used, and whether the text was shortened. If `callAi` fails, record `failed` with its Thai message and stop. If `isRelevant === false`, record `completed`, then push `skipped` records for stages 2–4 and return a result containing only `notRelevantMessage`.
2. **`retrieveCorridorAndProjects`** — pure function calling `Reference_Loader` (no AI). Looks up `canonicalRoadId` in `bkk-road-corridors.json`; if absent, returns `landmarksChainKm: []` (never fabricated). Loads and filters the warranty CSV and district CSV by road + district. Any file read failure is caught, the file name pushed into `missingReferenceFiles`, and an empty array substituted.
3. **`analyzeConflictAndSynthesizeOrder`** — see section 3b. With fewer than two landmarks it skips the AI call and returns `NEEDS_CLARIFICATION`. Otherwise one `callAi` call places the work on the landmark chain and reads the flags, then `conflictMath.ts` computes everything else. Same failure handling as Stage 1.
4. **`applyPostProcessGuardrails`** — pure deterministic function (see `guardrails.ts` below); never calls `callAi`.

### 3b. Conflict Analysis (`src/lib/ai/conflictMath.ts`, `orderLetter.ts`, `prompts.ts`)

The AI is good at reading Thai text and poor at arithmetic, so Stage 3 splits the work (Requirements 7.16 to 7.20).

**The AI returns** (`stage3OutputSchema`): `planKmStart`, `planKmEnd` (the work placed on the landmark chain, or null), `planKmBasis` (Thai sentence naming the landmarks used), `roadOwnerIfNotBma`, `overlapsPttGasPipeline`, `overlapsMrtaStructure`, and `orderLetterTh`.

**The code computes** (`analyzeConflicts`), for every existing project on the road whose km range overlaps the plan:
- overlap in meters (`overlapMeters`), and same side / opposite side / unknown (`sideRelation`; both-sides and central carriageway count as the same side; an unknown plan side never counts as direct overlap),
- months between the two projects (`gapMonths`; 0 when they share a month; null when a date is missing),
- warranty status: the plan starts on or before the project's warranty end month,
- the level of each pair: warranty violation `CRITICAL`; same side, overlap of 100 m or more and gap of 6 months or less `CRITICAL`; gap of 7 to 12 months `HIGH`; opposite sides in the same months `HIGH` with a bottleneck warning; unknown date or side `HIGH`; everything else `NORMAL`,
- the overall level: the worst pair, raised to `CRITICAL` by a PTT pipeline (depth over 1.2 m or not stated) or an MRTA structure, and to at least `HIGH` by a road owned by another agency,
- the score: base 80 / 60 / 10 for CRITICAL / HIGH / NORMAL (25 when only informational overlaps exist), plus 5 for every trigger after the first, capped at 100 / 74 / 49,
- savings: merged length of same-side direct overlaps at `HIGH` or above, times 2.5 m, times 650 (asphalt, the default when the document does not say) or 1,200 (concrete) THB per sqm, plus 150,000 THB per kilometer of that length. The inputs are returned as `savingsInputs`.

**The letter:** the AI writes the wording with the tokens `{{AGENCY_LIST}}`, `{{KM_RANGE}}`, `{{OVERLAP_M}}`, `{{SAVINGS_THB}}`. `fillOrderLetter` replaces them with the computed values and adds any fact whose token the AI left out. A footer states that the draft must be checked by an authorised officer. The letter is produced for `HIGH` and `CRITICAL` only.

Because the numbers come from code and the reference files, the same document and the same data always give the same level, score and savings.

### 4. Guardrails Module (`src/lib/ai/guardrails.ts`)

```typescript
export function applyGuardrails(stage1: Stage1Result, stage3: Stage3Result):
  { result: AnalysisResult; corrections: string[] }; // the orchestrator writes `corrections` to the Stage 4 trace message

export function maskPdpa(text: string): string; // shared by guardrails and Case_Store
export function maskPdpaDeep<T>(value: T): T;    // masks every string inside an object or array
export function buildNotRelevantResult(message: string, stage1?): AnalysisResult; // isRelevant false, no conflict data, agencyGroup null
```

Order of operations inside `applyGuardrails`:
1. Clamp `conflictScore` to `[0, 100]`; record a correction note if clamped.
2. Floor negative `savingsEstimateTHB` to `0`; record a correction note if changed.
3. If `extractionConfidence < 60` **or** both `soiRange` and landmark fields are empty, force `conflictLevel = "NEEDS_CLARIFICATION"`.
4. Otherwise assert `conflictLevel` matches the score band (`CRITICAL` 75–100, `HIGH` 50–74, `NORMAL` 0–49); if mismatched, recompute level from the score band (AI-returned level never overrides the deterministic band mapping, except the confidence/location override above, which takes precedence).
5. If level is `NEEDS_CLARIFICATION`: drop any suspension recommendation text, drop `jointTrenchingOrderText`, and set `clarificationRequestText` to a Thai request for a kilometer-level diagram.
6. If level is `NORMAL`: drop `jointTrenchingOrderText` if present.
7. Run `maskPdpa` over every string field in the result (`notRelevantMessage`, `clarificationRequestText`, `jointTrenchingOrderText`, conflict rule text, agency names).

`maskPdpa` regex rules:
- Thai mobile numbers starting 06, 08 or 09, written `0812345678`, `081-234-5678`, `081 234 5678`, in Thai numerals, or as `+66 81 234 5678` → `081-XXX-XXXX` (the first three digits are kept). Nine-digit landline numbers are office numbers and are not masked.
- National ID: 13 digits, plain or written `1-2345-67890-12-3` → `X-XXXX-XXXXX-XX-X`.
- Patterns use digit look-arounds instead of `\b`, so surrounding Thai letters do not block a match and longer digit strings (such as budgets) are not cut.

### 5. Reference Loader (`src/lib/reference/loader.ts`)

```typescript
export interface LoadResult<T> { data: T; missingFiles: string[]; warnings: string[] }

export function loadCorridors(dir?): LoadResult<CorridorRecord[]>;
export function loadCorridor(canonicalRoadId: string, dir?): LoadResult<CorridorRecord | null>;
export function loadWarrantyRegistry(dir?): LoadResult<WarrantyRegistryRow[]>;       // 01-bma-road-under-warranty.csv
export function loadRegisteredRoads(dir?): LoadResult<RegisteredRoadRecord[]>;      // 04 (สนย. main roads) + 05 (สนข. soi)
export function loadDistrictNames(dir?): LoadResult<string[]>;                      // bkk-50-districts.json
export function loadRepairCosts(): ReferenceCosts;                                  // 650 / 1,200 / 150,000 THB and 2.5 m trench width
export function retrieveReference(query: { canonicalRoadId: string | null; district: string | null }, dir?): Stage2Result;
```

Reads only from `src/data/reference/`. Every function wraps file I/O in try/catch and returns empty data plus the file name in `missingFiles` on error instead of throwing, so Stage 2 never crashes the pipeline. Parsed files are cached and re-read when the file changes.

Facts about the real data files that the loader handles:
- Corridor works use `roadSide` values `ODD_SOI_SIDE` and `BOTH_SIDES`; the loader maps them to the contract values `ODD`, `EVEN`, `BOTH_SIDES`, `CENTRAL`. A work with an unknown side, a missing or reversed km range is skipped and reported in `warnings`.
- Planned works carry `startMonth` and `endMonth` (YYYY-MM). Warranty works carry `completedMonth` and `warrantyExpiresMonth`. These are copied to `ExistingProject`.
- `warrantyRecordsMatched` is the corridor works whose status is `COMPLETED_UNDER_WARRANTY` (they have km positions). The warranty CSV rows have no km position, so they are returned separately as `warrantyRegistryRows`, as evidence for the AI prompt and the trace.
- The warranty CSV has quoted line breaks in headers and cells, and dates such as `28 ต.ค. 67`, `23. ธ.ค. 67` and `24 Oct 67` with two-digit Buddhist Era years. `src/lib/reference/csv.ts` and `thaiDate.ts` read these into YYYY-MM.
- Road names in the registries do not always match the standard name: Rama 9 appears as `พระราม 9`, not `พระรามที่ 9`. Matching uses the standard name plus all aliases, with whitespace removed and Thai numerals converted, against the road-name column only.
- Registered roads are filtered by district (the extracted district, or the districts of the corridor when none was given) and capped at 40 rows for the prompt; `registeredRoadsTotal` keeps the full count.
- A road that is not in the corridor file gives empty landmarks, projects and registry rows. Nothing is substituted.

### 6. Case Store (`src/lib/db/caseStore.ts`)

```typescript
export function saveCase(planText: string, result: AnalysisResult, pipelineTrace: PipelineTraceRecord[]): CaseRecord;
export function listCases(): { caseId: string; createdAt: string; conflictLevel: ConflictLevel }[];
export function getCase(caseId: string): CaseRecord | null;
```

Backed by `data/runtime-cases.json`. On first access, if the file is missing, creates it with `[]`. If the file contains invalid JSON, logs a Thai warning, returns an empty list, and does not delete or overwrite the corrupt file. `saveCase` applies `maskPdpa` to `planText` before writing (reusing the Stage 4 masking function) and never writes an entry that wasn't produced by `runPipeline`.

### 7. API Routes

- `POST /api/analyze` (`src/app/api/analyze/route.ts`): validates body size/type (reject > 10 MB or unsupported mime with a Thai `ApiErrorResponse`), calls `runPipeline`, calls `saveCase`, returns `AnalyzeApiResponse`. Wraps the whole handler in try/catch returning `{ errorCode, message }` with no stack trace on any unhandled error.
- `GET /api/cases` (`src/app/api/cases/route.ts`): returns `listCases()`.
- `GET /api/cases/[id]` (`src/app/api/cases/[id]/route.ts`): returns `getCase(id)` or a 404 Thai `ApiErrorResponse` if not found.
- `GET /api/health` (`src/app/api/health/route.ts`): returns a `HealthResponse` (defined in `contract.ts`): OCR `ready` or `unavailable` (calls `GET ${OCR_SERVICE_URL}/health` with a 1.5-second timeout), AI provider name with `configured` and the names (not values) of missing environment variables, and the names of missing reference files. Wrapped in try/catch; a failing check is reported in the body, never as a stack trace.

### 8. UI Components

- `src/app/page.tsx` — Intake View: textarea, file input, 3 demo-sample buttons (static strings only, loaded from a local constants file mirroring `demo-test-inputs-planA.md`), submit button (disabled while `status !== "idle"`), and a 4-row stage tracker reflecting `PipelineTraceRecord[]` statuses as they stream (simple polling or a single awaited response given the local/demo scope — stages render their final statuses from the returned trace once the request resolves, with an optimistic "running" placeholder shown immediately on submit).
- `src/components/CommandView.tsx` — renders `RoadLocation`, color-coded `ConflictLevel` badge, conflict list table, savings breakdown, `PipelineTrace` panel, jurisdiction alert banner, clarification banner, and the Joint Trenching Order panel with "view letter" / "copy" buttons (clipboard write wrapped in try/catch with a Thai fallback message on failure).
- `src/components/IntakeForm.tsx`, `src/components/StageTracker.tsx`, `src/components/OrderLetter.tsx` — supporting pieces split out of the two views above.

### 9. UI Redesign: Command Map (Dev 3 only)

Supersedes the *layout* of section 8. Behaviour already built in tasks 9.1–9.3 (API calls, type guards, error boundary, PDPA-safe display, accessibility bar) is kept and moved into the new layout. Visual source: `03-KIRO-UXUI-PROMPT-ออกแบบหน้าจอ-xray-map.md` section 2 (ui-design tokens, map look, component specs) and the prototype at `../ai-dlc-menatransport/bkk-roadwork-xray-map/` (look only; no code or case data is copied).

**File fence:** `src/components/**`, `src/app/page.tsx`, `src/app/globals.css`, `src/app/layout.tsx` (fonts only). Reads, never edits, `src/types/contract.ts` and `src/data/reference/bkk-road-corridors.json`.

#### 9.1 Prerequisite outside Dev 3 (PM approves, one commit)

| Item | Source | Target |
|---|---|---|
| `maplibre-gl@^5`, `pmtiles@^4` | npm | `package.json` |
| Basemap tiles (31.6 MB, Bangkok only, works offline) | prototype `web/public/tiles/bangkok.pmtiles` | `public/tiles/` |
| Province outline, mask, 50 districts, district labels | prototype `web/public/data/bkk-outline.geojson`, `bkk-outline-mask.geojson`, `bkk-districts.geojson`, `bkk-district-labels.geojson` | `public/data/` |
| Map style values (colours and road widths only) | prototype `web/src/lib/map-style.ts` | `docs/ui-reference/map-style.reference.ts` |

`cases.geojson` and `web/src/lib/cases.ts` are never copied: they hold pre-written demo cases and AI text.

#### 9.2 Contract mapping (the prompt file uses names the contract does not have)

| Prompt name | Field actually used | Note |
|---|---|---|
| `UrgencyLevel` | `AnalysisResult.conflictLevel` | same 4 values |
| `severityScore` | `conflictScore` | |
| `confidenceScore` | `extractionConfidence` | |
| `financialImpactTHB` | `savingsEstimateTHB` | |
| `officialOrderDraft` | `jointTrenchingOrderText` | |
| `conflictType` | derived per entry: `isWarrantyViolation`, `isDirectSpatialOverlap`, `bottleneckWarning`, `pttMarkingRequired`, `jurisdictionAlert` | Thai labels in `uiLabels.ts` |
| `conflictingProjects` geometry | `conflicts[].otherProjectId` → `existingAndPlannedWorks[].kmStart/kmEnd` in the corridor JSON → interpolated on `landmarksKm` lat/lng | static reference, not AI output |
| case line on map | corridor polyline of `roadLocation.canonicalRoadId` | the contract has no km range for the new plan |
| `extraRequirementResult` | `result.extensions` | shown as key/value only when present |
| `reducedLaneClosureDays`, `aiReasoningBullets`, `startMonth/endMonth`, `PATCH /api/cases/[id]` status buttons | **none** | not shown. Needs a contract change by Dev 1/Dev 2 first (see 9.8) |

A case whose `canonicalRoadId` is null or not in the corridor file appears in the CaseStrip and DetailCard but draws nothing on the map, with the note "ไม่มีแนวถนนอ้างอิงบนแผนที่".

#### 9.3 Component tree and state

```
page.tsx  (state: view, run status, trace, error, notRelevant, activeCaseId, cases[], filters)
├─ Navbar                      logo + title, view tabs (segmented), road/soi/district search
├─ IntakeView                  view 1
│  ├─ IntakeForm (restyled)    dropzone + "วางข้อความ" tab + demo samples (no district field: AnalyzeRequestBody has none)
│  ├─ StageTracker (restyled)  vertical 4-stage stepper, pulse on the running stage only
│  ├─ ResultCard               level badge, score, confidence, road/soi/side, savings, "ดูบนแผนที่"
│  └─ NoticeBox                error (yellow, retry) / not relevant (neutral)
└─ CommandView                 view 2, h-dvh, no page scroll
   ├─ BangkokRoadMap           next/dynamic ssr:false; MapLibre + PMTiles; case lines + pill markers
   │  └─ CityIntro             one-shot 3.4 s intro, aria-hidden, unmounts on animationend
   ├─ KpiBar                   4 tiles, top-centre
   ├─ LeftColumn (28rem)       Toolbar (filter, dashboard, new document) + DetailCard
   ├─ SideSwitcher             right edge: text size 14/16/18, CVD palette, voice read-out
   ├─ ZoomControl              bottom-right, above attribution
   ├─ CaseStrip                bottom, horizontal scroll, inline urgency legend
   └─ Dialog                   FilterDialog, OrderLetterDialog (modal ≥820px, bottom sheet <820px)
```

Case data loading in `page.tsx`: `GET /api/cases` gives `CaseSummary[]` (no road, score or savings), so the page then fetches `GET /api/cases/[id]` for each case, at most 4 in parallel, and keeps `CaseRecord[]`. A case that fails to load shows as a grey "โหลดเคสไม่สำเร็จ" card with a retry button; the others still render. After a successful `POST /api/analyze` the new record is added directly without refetching.

Derived values (all computed from loaded records, nothing stored): CaseStrip order = `conflictScore` desc, then `createdAt` desc. KPI = total cases, `CRITICAL` count, sum of `savingsEstimateTHB` (shown in ล้านบาท to 2 decimals), `NEEDS_CLARIFICATION` count.

#### 9.4 Wireframes

Desktop ≥820px (Command view):
```
┌─ Navbar ─────────────────────────────────────────────────────────────────────┐
│ [■] เอกซเรย์ถนน กทม.        [ยื่นตรวจแผนขุด | ศูนย์บัญชาการ]   [ค้นหา ถนน/ซอย/เขต] │
├──────────────────────────────────────────────────────────────────────────────┤
│16┌Toolbar──────────────┐16  ┌KPI: เคสทั้งหมด│วิกฤต│งบประหยัดได้│ขอข้อมูลเพิ่ม┐       │
│  │ตัวกรอง (2) │ ▦ │ ⇪   │    └──────────────────────────────────────────┘ ┌─┐ │
│  └─────────────────────┘                                                │ก│ │
│  ┌DetailCard───────────┐            MAP (MapLibre, full bleed)           │ก│ │
│  │ ● วิกฤต  AI 82%   ✕ │                                                 │ก│ │
│  │ ถนนพระรามที่ 9        │         ━━━ case line (level colour)            │◐│ │
│  │ ซอย 7–13 · ซอยเลขคี่  │         ─── other project (agency colour)        │🔊│ │
│  │ ⌖ เขตห้วยขวาง          │           (●1 ถ.พระราม 9)  pill marker         └─┘ │
│  │ คะแนน 82 · 1.2 ล้านบาท│                                                 ┌─┐ │
│  │ รายการทับซ้อน …       │                                                 │+│ │
│  │ ▸ ข้อมูลที่ AI สกัด     │                                                 │−│ │
│  │[ร่างหนังสือสั่งยุบรวม][คัดลอก]│                                           └─┘ │
│  └─────────────────────┘  ┌CaseStrip: รายการที่ AI พบ · 6   ●วิกฤต ●สูง ●ปกติ ●ขอข้อมูล┐│
│                           │[card][card][card][card] → (scroll, no scrollbar)│76 │
│                           └─────────────────────────────────────────────────┘ © │
└──────────────────────────────────────────────────────────────────────────────┘
All floating panels sit 16px from the map edge and 16px from each other.
```

Desktop Intake view:
```
┌─ Navbar ───────────────────────────────────────────────────────┐
│  ┌ Card (radius 18) ──────────────┐  ┌ Card ─────────────────┐ │
│  │ [ไฟล์ PDF/รูป | วางข้อความ]      │  │ AI 4 ด่าน               │ │
│  │ ┌╌╌ dropzone (dashed 2px) ╌╌┐  │  │ ① สกัดพิกัด   ✓ 2,310 ms │ │
│  │ ╎   ลากไฟล์มาวาง หรือกดเลือก   ╎  │  │ ② ค้นข้อมูลอ้างอิง ◌ กำลังทำ│ │
│  │ └╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┘  │  │ ③ วิเคราะห์จุดชน  · รอคิว  │ │
│  │ ตัวอย่างเอกสาร: [1] [2] [3]      │  │ ④ ตรวจความถูกต้อง · รอคิว  │ │
│  │                                │  ├───────────────────────┤ │
│  │                 [ส่งตรวจ 4 ด่าน]  │  │ ResultCard / Notice    │ │
│  └────────────────────────────────┘  └───────────────────────┘ │
│  เคสที่วิเคราะห์แล้ว (list, newest first)                           │
└────────────────────────────────────────────────────────────────┘
```

Mobile <820px: Navbar wraps (tabs full width, one "ก ▾" popover replaces SideSwitcher); Command view = map 420px tall, then KPI 2×2, DetailCard, CaseStrip as a vertical list; dialogs become bottom sheets; page scrolls normally.

#### 9.5 Map behaviour (from ui-design "หน้าตาแผนที่", values unchanged)

- Style: "road atlas" values from `map-style.reference.ts`; Thai road labels; glyphs from `protomaps.github.io/basemaps-assets` (the only online dependency; if glyphs fail, labels are missing but the map still renders).
- Outside Bangkok: mask `#E7EAEE` at 0.85. Province edge in 3 layers (glow `#C9D6EE`, white, line `#5B6B8C`). District edges dashed `#A8A3B8` [3,2]; labels `#6B6880` at zoom 9.5–15.5.
- Options: `renderWorldCopies:false`, rotation and pitch off, own attribution "© OpenStreetMap contributors · Protomaps", minZoom 9.5, maxZoom 18, first view `fitBounds(BKK_BOUNDS)`.
- `setPadding` matches the panels that cover the map (left = left column right edge + 24, top = under KPI + 12, bottom = above CaseStrip + 12, right 84). `maxBounds` is recomputed on `moveend`/`resize` only: BKK_BOUNDS grown by (padding + 280px) × degrees-per-pixel at the current zoom (`k = 360 / (512 × 2^zoom)`).
- Selecting a case: `setMaxBounds(null)`, `fitBounds(case bbox, { padding: 40, maxZoom: 15, duration: 700 })`, then restore on `moveend`. Use a `ready` flag from the `load` event.
- Case line: two layers (white casing w+4, colour w); selected w=12 opacity 1, others w=8 opacity 0.75. Conflicting projects: 4px line in agency colour, PTT dashed. Clicking a line or marker selects the case.
- Pill marker: `maplibregl.Marker` with a 30px pill (18px number circle in level colour + short road name); selected = ink background, white text.
- If MapLibre fails to initialise (WebGL off, tiles missing), the map area shows a neutral notice and the panels keep working.

#### 9.6 Visual tokens

Already in `globals.css` (ground, stage, card, panel, hover, ink, line, 4 level colours, CVD palette). Added in this redesign:
- Agency colours: BMA groups `#334155`, MWA `#2F6FED`, MEA `#D97706`, TELECOM `#8B5CF6`, MRTA `#0F766E`, PTT `#B91C1C` (dashed), HIGHWAYS_GROUP `#64748B`. Map lines also use the CVD palette when it is on.
- Desktop root font size = chosen size × 0.9 (14→12.6px, 16→14.4px, 18→16.2px); mobile 100%. No CSS `zoom` (it breaks MapLibre hit-testing).
- Panel shadows: toolbar `0 4px 16px rgb(17 24 39/.08)`, DetailCard `0 10px 32px rgb(17 24 39/.12)`. Radius: buttons 10, toolbar 14, cards 18.
- Motion 200–250 ms; CityIntro keyframes as specified; all motion off under `prefers-reduced-motion`.

#### 9.7 Screen states

| State | Where | Shown as |
|---|---|---|
| No cases yet | Command | Map stays; CaseStrip slot shows "ยังไม่มีเคส" + button to Intake; KPI tiles show "–" |
| Loading cases | Command | KPI and CaseStrip skeletons; map renders immediately |
| Running analysis | Intake | Stepper pulses the current stage only; no result text until the response arrives |
| `ApiErrorResponse` | Intake | Yellow box with `message` + the partial `pipelineTrace` + "ลองใหม่" button |
| Not relevant | Intake | Neutral box with `notRelevantMessage`; stages 2–4 shown as skipped |
| Wrong file type / >10 MB | Intake | Inline Thai message under the dropzone, no request sent |
| `NEEDS_CLARIFICATION` | ResultCard, DetailCard | Yellow badge, `clarificationRequestText`, no order button; action "ขอผังกิโลเมตร/จุดสังเกตเพิ่ม" copies the request text |
| Render crash | both | Existing `ResultViewBoundary` / `error.tsx`, never a blank page or stack trace |

#### 9.8 Not in this redesign (needs Dev 1/Dev 2 contract or API change first)

Approve / hold buttons (`PATCH /api/cases/[id]` does not exist), lane-closure-days KPI, AI reasoning bullets, project timeline bars (`projectPeriod` is not in `AnalysisResult`), and an EN language toggle (Thai-only per Requirement 15). The DetailCard leaves room for them so they can be added without a layout change.

## Data Models

Reference data on disk (read-only, `src/data/reference/`):
- `bkk-road-corridors.json` — per-road `canonicalRoadId`, `aliases`, `districts`, `landmarksKm`, `existingAndPlannedWorks`, `sensitiveZones`, and `bmaStandardRepairCostsTHB`.
- `01-bma-road-under-warranty.csv` — warranty road registry (road id, completion month, warranty expiry).
- `05-bma-district-registered-roads-2026-11.csv` — district-level soi registry.
- `bkk-50-districts.json` — district name/id lookup.

Runtime data (`data/runtime-cases.json`): an array of `CaseRecord`, append-only from the app's perspective (no update/delete endpoints in this MVP).

## Error Handling

| Failure point | Handling |
|---|---|
| Empty submission | Intake View blocks client-side, shows Thai message, no network call (Req 1.3) |
| Oversized/unsupported file | Blocked client-side and re-checked server-side in the route handler (Req 1.4) |
| Stage 1/3 AI call times out or returns invalid schema | `callAi` retries once on fallback model; on second failure, Orchestrator marks that stage `failed`, stops the pipeline, returns Thai message + full trace (Req 12.1–12.3) |
| Stage 2 missing/corrupt reference file | Reference_Loader returns empty data; Stage 2 records the missing file name in the trace message; pipeline continues (Req 6.5) |
| OCR service not running, slow, or answering with an error | `tryLocalOpenThaiOcr` returns `unavailable`; Stage 1 sends the file to the AI as multimodal input and notes the fallback in the trace |
| OCR finds no text in the file | Relevance guard rejects without an AI call; Intake View shows a Thai alert asking for a clearer file |
| Document is not a roadwork or utility plan | Relevance guard rejects without an AI call (or the AI sets `isRelevant: false`); stages 2–4 are skipped; Intake View shows the Thai message as an alert |
| Unhandled exception in any API route | Caught at the route boundary, returns `{ errorCode, message }` JSON, never a stack trace (Req 12.4) |
| `runtime-cases.json` missing | Created with `[]` on first write/read (Req 13.4) |
| `runtime-cases.json` corrupt | Returns `[]` + Thai warning; file left untouched for manual recovery (Req 13.5) |
| Unknown case id requested | Route returns 404 JSON with Thai message (Req 13.6) |
| Clipboard write fails | Command View shows Thai manual-copy instruction (Req 10.4) |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Thai numeral normalization preserves non-numeral content

For any input string, converting Thai numerals (๐–๙) to Arabic numerals SHALL change only the numeral characters and SHALL leave every other character in the string identical and in the same relative order.

**Validates: Requirements 5.1**

### Property 2: Submission gating on document presence

For any intake state where the text field is empty or contains only whitespace and no file is attached, submitting SHALL NOT invoke the analysis API, and for any intake state with non-whitespace text or an attached file, submitting SHALL invoke the analysis API exactly once.

**Validates: Requirements 1.2, 1.3**

### Property 3: File constraint validation

For any attached file, submission SHALL be blocked with a Thai message naming the limit or accepted types if and only if the file's size exceeds 10 MB or its MIME type is outside {PDF, PNG, JPEG, WebP}.

**Validates: Requirements 1.4**

### Property 4: Demo sample selection never triggers analysis

For any of the three demo samples, selecting it SHALL set the textarea content to exactly that sample's text and SHALL NOT invoke the analysis API.

**Validates: Requirements 2.2, 2.4**

### Property 5: Pipeline trace completeness and stage ordering

For any analysis run, the returned `PipelineTrace` SHALL contain exactly one record per stage in the fixed order [extractAndNormalizePlan, retrieveCorridorAndProjects, analyzeConflictAndSynthesizeOrder, applyPostProcessGuardrails], and each record's `durationMs` SHALL be a non-negative number.

**Validates: Requirements 3.3, 4.1, 4.4**

### Property 6: AI call count per stage is fixed

For any analysis run in which the relevance guard does not reject the document, the number of `AI_Client` invocations attributable to `extractAndNormalizePlan` SHALL equal exactly 1, to `analyzeConflictAndSynthesizeOrder` SHALL equal exactly 1 (when Stage 3 runs), and to `retrieveCorridorAndProjects` and `applyPostProcessGuardrails` SHALL equal exactly 0. When the relevance guard rejects the document, the number of `AI_Client` invocations in the whole run SHALL equal 0.

**Validates: Requirements 4.2, 6.4**

### Property 7: Non-relevant documents skip stages 2–4

For any Plan_Document for which Stage 1 returns `isRelevant: false` or the relevance guard rejects the document, the Orchestrator SHALL record stages 2, 3, and 4 with status `skipped` and SHALL return a result containing only a Thai not-relevant message, with no conflict, savings, or order data populated.

**Validates: Requirements 5.5, 5.14, 5.15, 5.18**

### Property 8: Stage 1 output shape and agency grouping

For any successful Stage 1 AI response, the returned `Stage1Result` SHALL include non-null `isRelevant`, `roadLocation`, `extractionConfidence` (0–100), `agency`, `projectPeriod`, and `budgetTHB` fields, and `agencyGroup` SHALL be one of the seven defined `AgencyGroup` values.

**Validates: Requirements 5.3, 5.4**

### Property 9: OCR first, multimodal fallback for file input

For any Plan_Document submitted as an image or PDF file: if the OCR client returns `ok`, the payload passed to `callAi` in Stage 1 SHALL contain that text and no `media` entry; if it returns `unavailable`, the payload SHALL include a `media` entry with the file's content and the stage SHALL NOT fail because of the OCR client; if it returns `no_text`, `callAi` SHALL NOT be invoked. Whenever `callAi` is invoked in Stage 1 it SHALL be invoked exactly once.

**Validates: Requirements 5.6, 5.7, 5.8, 5.9, 5.14**

### Property 10: Malformed AI output fails its stage safely

For any AI response that does not validate against the expected stage's JSON schema, the owning stage (`extractAndNormalizePlan` or `analyzeConflictAndSynthesizeOrder`) SHALL be recorded with status `failed` and a Thai error message, and the Orchestrator SHALL NOT throw an unhandled exception.

**Validates: Requirements 5.12, 7.15**

### Property 11: Corridor lookup never fabricates landmarks

For any `canonicalRoadId` present in `bkk-road-corridors.json`, `loadCorridor` SHALL return exactly that road's `landmarksChainKm` entries; for any `canonicalRoadId` absent from the file, `loadCorridor` SHALL return an empty `landmarksChainKm` array and SHALL NOT synthesize substitute entries.

**Validates: Requirements 6.1, 6.6**

### Property 12: Warranty/district record retrieval is filtered correctly

For any road and district pair, every record returned by the warranty and district lookups SHALL match that road and that district; no record for a different road or district SHALL be included.

**Validates: Requirements 6.2**

### Property 13: Missing reference file degrades gracefully

For any reference file that is absent or unreadable, `Reference_Loader` SHALL return an empty result for that file instead of throwing, and `retrieveCorridorAndProjects` SHALL record that file's name in the pipeline trace message.

**Validates: Requirements 6.5**

### Property 14: Overlap length is computed correctly

For any two kilometer ranges on the same `landmarksChainKm`, the computed overlap length in meters SHALL equal `max(0, min(aEnd, bEnd) - max(aStart, bStart)) * 1000`, matching the standard interval-intersection formula.

**Validates: Requirements 7.2**

### Property 15: Direct spatial overlap classification

For any two projects on the same road side (or the central carriageway) with overlap ≥ 100 meters, the pair SHALL be classified as `Direct_Spatial_Overlap`; for any pair with overlap < 100 meters, or on opposite odd/even sides without a central-carriageway component, the pair SHALL NOT be classified as `Direct_Spatial_Overlap`.

**Validates: Requirements 7.3, 7.4**

### Property 16: Opposite-side bottleneck warning

For any two projects on opposite odd/even sides of the same road segment, a cumulative traffic bottleneck warning SHALL be present in the conflict entry if and only if both projects' periods overlap in time.

**Validates: Requirements 7.4**

### Property 17: Warranty violation forces CRITICAL

For any planned excavation whose road and kilometer range intersect a warranty record still within its 24-month Warranty_Period, the resulting `conflictLevel` SHALL be `CRITICAL`.

**Validates: Requirements 7.5**

### Property 18: Time-gap-based severity classification

For any two same-side projects, if their time gap is ≤ 6 months the resulting `conflictLevel` SHALL be `CRITICAL` with a Joint Trenching recommendation present; if the gap is > 6 and ≤ 12 months, the resulting `conflictLevel` SHALL be `HIGH`.

**Validates: Requirements 7.6, 7.7**

### Property 19: Cross-jurisdiction roads escalate severity

For any project on a road under the Department of Highways, the Department of Rural Roads, or the Expressway Authority of Thailand, the resulting `conflictLevel` SHALL be `HIGH` or `CRITICAL`, and a jurisdiction alert naming the owning agency SHALL be present.

**Validates: Requirements 7.8**

### Property 20: High-risk utility overlaps force CRITICAL

For any project with excavation depth > 1.2 meters overlapping a PTT high-pressure gas pipeline, or any project overlapping an MRTA tunnel structure, the resulting `conflictLevel` SHALL be `CRITICAL`, and in the PTT case a requirement for PTT engineers to mark the pipeline SHALL be present.

**Validates: Requirements 7.9, 7.10**

### Property 21: No-overlap projects classify as NORMAL

For any project with no overlapping project on the same road side and kilometer range, the resulting `conflictLevel` SHALL be `NORMAL` and `conflictScore` SHALL be in the range 0–49.

**Validates: Requirements 7.11**

### Property 22: Savings estimate formula

For any overlap length, repair cost rate, and avoided traffic-management cost, `savingsEstimateTHB` SHALL equal `(overlapMeters * 2.5 * costPerSqm) + avoidedTrafficManagementCost`.

**Validates: Requirements 7.12**

### Property 23: Joint Trenching Order presence correlates with conflict level

For any analysis result, `jointTrenchingOrderText` SHALL be present and SHALL contain the involved agencies, road, kilometer range, overlap length, and savings figure if and only if `conflictLevel` is `CRITICAL` or `HIGH`; for any result where `conflictLevel` is `NORMAL` or `NEEDS_CLARIFICATION`, `jointTrenchingOrderText` SHALL be absent.

**Validates: Requirements 7.13, 7.14, 8.10**

### Property 24: Guardrail score and savings invariants

For any guardrail-validated `AnalysisResult`, `conflictScore` SHALL be an integer in the range [0, 100] and `savingsEstimateTHB` SHALL be ≥ 0, regardless of the raw values produced by Stage 3.

**Validates: Requirements 8.1**

### Property 25: Guardrail clamping records corrections

For any raw `conflictScore` outside [0, 100], the guardrail output SHALL clamp it to the nearest bound and SHALL record the correction in the pipeline trace; for any negative raw `savingsEstimateTHB`, the guardrail output SHALL set it to 0 and SHALL record the correction in the pipeline trace.

**Validates: Requirements 8.2, 8.3**

### Property 26: Conflict level matches score band

For any guardrail-validated result whose `conflictLevel` is not `NEEDS_CLARIFICATION`, the level SHALL correspond to the band containing `conflictScore` (CRITICAL 75–100, HIGH 50–74, NORMAL 0–49).

**Validates: Requirements 8.4**

### Property 27: PDPA masking is applied everywhere and idempotently

For any output or stored text containing a Thai mobile number pattern or a 13-digit national ID pattern, every occurrence SHALL be replaced with its masked form in every output field (including the Joint Trenching Order text and the stored case's plan text), and re-applying the masking function to already-masked text SHALL produce the same masked text unchanged.

**Validates: Requirements 8.5, 8.6, 10.5, 13.8**

### Property 28: Low confidence or missing location forces clarification

For any Stage 1 result with `extractionConfidence < 60`, or any result where both `soiRange` and the landmark fields are empty, the guardrail output's `conflictLevel` SHALL be `NEEDS_CLARIFICATION`.

**Validates: Requirements 8.7, 8.8**

### Property 29: Clarification state removes suspension and adds request text

For any result with `conflictLevel` of `NEEDS_CLARIFICATION`, the output SHALL NOT contain a suspension recommendation and SHALL contain a Thai request for a kilometer-level location diagram.

**Validates: Requirements 8.9**

### Property 30: Retry exhaustion fails the stage without crashing

For any AI call whose primary and fallback model attempts both fail, the Orchestrator SHALL mark the owning stage as `failed`, SHALL return a JSON result containing a Thai message and the full `PipelineTrace`, and SHALL NOT throw an unhandled exception.

**Validates: Requirements 12.3**

### Property 31: Unhandled API errors never leak stack traces

For any unhandled error raised inside an API route handler, the route SHALL return a JSON response containing an `errorCode` and a Thai `message`, and the response body SHALL NOT contain the string "at " followed by a file path or any other stack-trace-shaped content.

**Validates: Requirements 12.4**

### Property 32: Case save/read round trip

For any completed analysis, saving the case and then reading it back by its `caseId` SHALL return a `CaseRecord` whose `planText` (post-masking), `result`, and `createdAt` are equivalent to what was saved.

**Validates: Requirements 13.1**

### Property 33: Case listing and lookup consistency

For any set of saved cases, `listCases()` SHALL include an entry for every saved case, and `getCase(id)` SHALL return the matching record for any id that was saved and SHALL return `null` for any id that was never saved.

**Validates: Requirements 13.2, 13.6**

### Property 34: Unknown case id yields a Thai not-found response

For any case id not present in the store, `GET /api/cases/[id]` SHALL return a not-found JSON response containing a Thai message.

**Validates: Requirements 13.6**

### Property 35: Plan preview numerals remain unchanged

For any source Plan_Document text, the raw preview shown in the Intake View SHALL equal the original source text exactly, with Thai and Arabic numerals unchanged; only the copy sent internally to the AI_Client SHALL be numeral-normalized.

**Validates: Requirements 15.3**

### Property 36: Relevance guard decisions

For any document text, source, and OCR confidence: if the text (with whitespace removed) contains at least one keyword from `ROADWORK_KEYWORDS`, the verdict SHALL be `PROCEED`; if it contains none, the verdict SHALL be `REJECT_NOT_ROADWORK` when the source is pasted text or the OCR confidence is 50 or higher, and `FALLBACK_TO_MULTIMODAL` when the source is OCR with confidence below 50. The verdict SHALL not depend on whitespace placement inside the text, and the function SHALL return the matched keywords it used.

**Validates: Requirements 5.13, 5.15, 5.16, 5.17**

### Property 37: Health endpoint never leaks secrets

For any combination of environment variables, OCR availability, and missing reference files, the `GET /api/health` response SHALL be valid JSON that lists only the names of missing environment variables and files, SHALL contain none of the configured credential values, and SHALL contain no stack-trace-shaped content.

**Validates: Requirements 16.1, 16.2**

## Testing Strategy

**Unit tests** cover specific examples and edge cases:
- Intake View renders the text area, file selector, and three demo-sample buttons with their exact labels (Req 1.1, 2.1).
- Selecting each of the three demo samples populates the textarea with that exact text (example instance of Property 4).
- `loadRepairCosts()` returns the exact fixed constants 650 / 1,200 / 150,000 THB (Req 6.3).
- CSV parsing of a known warranty-road row and a known district-road row yields the expected typed fields (Req 6.7).
- Clipboard write failure shows the Thai manual-copy fallback message (Req 10.4).
- `runtime-cases.json` missing on first run is created with `[]`; corrupt JSON yields `[]` plus a Thai warning without deleting the file (Req 13.4, 13.5).
- Command View displays the jurisdiction alert banner and the `NEEDS_CLARIFICATION` banner when those fields are present (Req 9.7, 9.8).
- API route integration test: a configured-but-unreachable AI provider surfaces a Thai configuration error naming the missing env var (Req 11.5), without exposing credential values.
- Integration test: a 15-second timeout triggers exactly one fallback-model retry (Req 12.1, 12.2), using a mocked clock and mocked `AI_Client`.

**Property tests** (minimum 100 iterations each, using a library such as `fast-check`) cover Properties 1–37 above. Each property test:
- Tags itself with **Feature: roadwork-conflict-xray, Property N: \<property text\>**.
- Uses generators for Thai/Arabic numeral strings, synthetic km ranges, synthetic `Stage1Result`/`Stage3Result` objects, synthetic corridor/warranty/district reference data, and mocked `AI_Client` responses (both well-formed and schema-violating) so that pure logic (overlap math, savings formula, masking, guardrail clamping, trace construction, store round-trips) is exercised across the input space without making real network or AI calls.
- For AI-call-count and payload-shape properties (6, 8, 9), the test mocks `callAi` and asserts on the captured call arguments and call count rather than invoking a real provider.

## File Layout Additions

```
src/
  types/contract.ts
  lib/
    ai/
      client.ts
      orchestrator.ts
      guardrails.ts
    reference/
      loader.ts
    db/
      caseStore.ts
  data/
    reference/
      bkk-road-corridors.json
      01-bma-road-under-warranty.csv
      05-bma-district-registered-roads-2026-11.csv
      bkk-50-districts.json
  app/
    api/
      analyze/route.ts
      cases/route.ts
      cases/[id]/route.ts
    page.tsx
  components/
    IntakeForm.tsx
    StageTracker.tsx
    CommandView.tsx
    OrderLetter.tsx
    AccessibilityBar.tsx      (logic reused by SideSwitcher)
    uiLabels.ts
    shell/       Navbar.tsx, SideSwitcher.tsx, Dialog.tsx
    intake/      IntakeView.tsx, ResultCard.tsx, NoticeBox.tsx
    command/     KpiBar.tsx, Toolbar.tsx, DetailCard.tsx, CaseStrip.tsx, FilterDialog.tsx, ZoomControl.tsx
    map/         BangkokRoadMap.tsx, mapStyle.ts, caseGeometry.ts, CityIntro.tsx
public/
  tiles/bangkok.pmtiles       (prerequisite 9.1)
  data/*.geojson              (prerequisite 9.1)
data/
  runtime-cases.json
```
