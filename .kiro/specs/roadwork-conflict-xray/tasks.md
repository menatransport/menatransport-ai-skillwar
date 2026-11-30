# Implementation Plan: BKK Roadwork & Utility Conflict X-Ray

## Overview

Implementation language: TypeScript (Next.js App Router, Tailwind CSS), matching the existing workspace. The plan builds bottom-up: shared contract types, reference data and loader, guardrails, AI client, orchestrator, case store, API routes, then the two UI views, and finally wiring. Property tests use `fast-check` with `vitest`. Test sub-tasks are optional (`*`).

## Tasks

- [x] 1. Project setup and shared contracts
  - [x] 1.1 Create contract types in `src/types/contract.ts`
    - Define all types and interfaces from the design (ConflictLevel, StageName, AgencyGroup, RoadLocation, Stage1Result, Stage2Result, Stage3Result, PipelineTraceRecord, AnalysisResult with optional `extensions`, AnalyzeApiResponse, ApiErrorResponse, CaseRecord)
    - _Requirements: 4.3, 14.2_

  - [x] 1.2 Set up test tooling and environment config
    - Add `vitest`, `fast-check`, and React testing dependencies; add a `test` script using `vitest --run`
    - Add `.env.example` listing `AI_PROVIDER`, model names, fallback model name, and credentials variables
    - Ensure `.gitignore` excludes `.env.local`
    - _Requirements: 11.4, 11.6_

  - [x] 1.3 Copy reference data into `src/data/reference/`
    - Copy `bkk-road-corridors.json` from `plan-A-roadwork-conflict/reference-data/`
    - Place the warranty CSV, district CSV, and `bkk-50-districts.json` in the same folder if available in the workspace
    - _Requirements: 6.8, 6.9_

  - [x] 1.4 Bring the OCR service into the repo at `services/openthai-ocr/`
    - Copy `openthai_ocr.py`, `requirements.txt`, `models/` (about 15 MB) and the README from `hackathon-prep-pack/openthai-ocr-service/`
    - Do not copy `.venv/`, `__pycache__/` or `.DS_Store`; add them to `.gitignore`
    - Change the default `--port` in `openthai_ocr.py` from 8088 to 8080 to match `OCR_SERVICE_URL`
    - Add npm script `ocr`: `cd services/openthai-ocr && .venv/bin/python openthai_ocr.py --serve --port 8080`
    - Document in the README: `uv venv --python python3.11 .venv`, install requirements, then `.venv/bin/python openthai_ocr.py --serve --port 8080`
    - _Requirements: 5.6, 5.7_

- [ ] 2. Reference loader
  - [x] 2.1 Implement `src/lib/reference/loader.ts`
    - Implement `loadCorridor(s)`, `loadWarrantyRegistry`, `loadRegisteredRoads`, `loadDistrictNames`, `loadRepairCosts` (650 / 1,200 / 150,000) and `retrieveReference` (builds the Stage 2 result), plus `csv.ts` and `thaiDate.ts` helpers
    - Wrap all file I/O in try/catch, return empty results on failure, never fabricate landmarks
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6, 6.7, 6.9_

  - [ ]* 2.2 Write property tests for the loader
    - **Property 11: Corridor lookup never fabricates landmarks**
    - **Property 12: Warranty/district record retrieval is filtered correctly**
    - **Property 13: Missing reference file degrades gracefully**
    - **Validates: Requirements 6.1, 6.2, 6.5, 6.6**

  - [ ]* 2.3 Write unit tests for the loader
    - Repair cost constants, CSV row parsing into typed fields
    - _Requirements: 6.3, 6.7_

- [ ] 3. Guardrails and PDPA masking
  - [x] 3.1 Implement `src/lib/ai/guardrails.ts`
    - Implement `maskPdpa` (Thai mobile and 13-digit national ID, idempotent)
    - Implement `applyGuardrails`: clamp score, floor savings, record corrections in trace, confidence/location override to NEEDS_CLARIFICATION, band-to-level enforcement, drop order text for NEEDS_CLARIFICATION and NORMAL, add Thai clarification request, mask all string fields
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 7.14, 10.5_

  - [ ]* 3.2 Write property tests for score, savings, and level band
    - **Property 24: Guardrail score and savings invariants**
    - **Property 25: Guardrail clamping records corrections**
    - **Property 26: Conflict level matches score band**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4**

  - [ ]* 3.3 Write property test for PDPA masking
    - **Property 27: PDPA masking is applied everywhere and idempotently**
    - **Validates: Requirements 8.5, 8.6, 10.5, 13.8**

  - [ ]* 3.4 Write property tests for clarification handling
    - **Property 28: Low confidence or missing location forces clarification**
    - **Property 29: Clarification state removes suspension and adds request text**
    - **Validates: Requirements 8.7, 8.8, 8.9, 8.10**

- [ ] 4. AI client adapter
  - [x] 4.1 Implement `src/lib/ai/client.ts`
    - Implement `callAi` with provider selection from env (Gemini default via `@google/genai`; other providers plug into the `PROVIDERS` table), text and PDF/image input, thinking level per stage
    - 15-second timeout via `AbortController`, one retry on fast-fallback model, JSON schema validation of output
    - Thai configuration error naming a missing env var without exposing credentials
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 12.1, 12.2, 5.12, 7.15_

  - [ ]* 4.2 Write unit tests for the AI client
    - Timeout triggers exactly one fallback retry (mocked clock and fetch)
    - Missing env var gives Thai error naming the variable, no credential value
    - Schema mismatch returns `ok: false`
    - _Requirements: 11.5, 12.1, 12.2, 5.12_

  - [x] 4.3 Implement local OCR client in `src/lib/ai/ocr.ts`
    - `tryLocalOpenThaiOcr(file)` posts `{ fileBase64, mimeType, maxPages: 3 }` to `${OCR_SERVICE_URL}/ocr` (default `http://127.0.0.1:8080`) with an 8-second timeout
    - Return `{ status: "ok", text, confidencePct, durationMs, engine, pagesRead, totalPages }` where `text` is built from `pages[].textNormalizedDigits`: drop blank pages, put a `[หน้า N]` marker before each page, do not use the service's page-separator string
    - Return `{ status: "no_text", durationMs }` when every page is blank
    - Return `{ status: "unavailable", reason }` (never throw) on connection error, timeout, non-OK status, or invalid JSON
    - Add `OCR_SERVICE_URL=http://127.0.0.1:8080` to `.env.example`
    - _Requirements: 5.6, 5.7, 5.8, 5.10, 5.11, 5.14_

  - [ ]* 4.4 Write unit tests for the OCR client
    - `ok` returns page-marked text, confidence, and page counts; blank pages are dropped
    - Blank-only response returns `no_text`; refused connection, timeout, HTTP 500 and invalid JSON return `unavailable`
    - _Requirements: 5.6, 5.7, 5.10, 5.14_

  - [x] 4.5 Implement relevance guard in `src/lib/ai/relevanceGuard.ts`
    - Export `ROADWORK_KEYWORDS` (Thai roads, work types, agencies, official-document terms) and `assessRelevance({ text, source, ocrConfidencePct })`
    - Match against the text with all whitespace removed; return `verdict`, `matchedKeywords`, and a Thai `messageTh` for rejections
    - Verdicts: `PROCEED` (at least one keyword), `REJECT_NOT_ROADWORK` (no keyword and pasted text, or OCR confidence 50 or higher), `FALLBACK_TO_MULTIMODAL` (no keyword and OCR confidence below 50)
    - Export a helper that removes control characters and limits text to 20,000 characters, and reports whether it shortened the text
    - _Requirements: 5.13, 5.15, 5.16, 5.17, 5.19_

  - [ ]* 4.6 Write property tests for the relevance guard
    - **Property 36: Relevance guard decisions**
    - Include the real samples as examples: the two demo PDF texts proceed; an empty OCR result for the coffee-cup image is handled by the orchestrator as `no_text`
    - **Validates: Requirements 5.13, 5.15, 5.16, 5.17**

- [ ] 5. Orchestrator and conflict helpers
  - [x] 5.1 Implement deterministic conflict helpers in `src/lib/ai/conflictMath.ts`
    - Functions for overlap meters, Direct_Spatial_Overlap classification, opposite-side bottleneck flag, time-gap severity, warranty/jurisdiction/PTT/MRTA escalation, and savings formula
    - Used to precompute facts for the Stage 3 prompt and to cross-check Stage 3 output
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12_

  - [ ]* 5.2 Write property tests for conflict helpers
    - **Property 14: Overlap length is computed correctly**
    - **Property 15: Direct spatial overlap classification**
    - **Property 16: Opposite-side bottleneck warning**
    - **Property 17: Warranty violation forces CRITICAL**
    - **Property 18: Time-gap-based severity classification**
    - **Property 19: Cross-jurisdiction roads escalate severity**
    - **Property 20: High-risk utility overlaps force CRITICAL**
    - **Property 21: No-overlap projects classify as NORMAL**
    - **Property 22: Savings estimate formula**
    - **Validates: Requirements 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12**

  - [x] 5.3 Implement `src/lib/ai/orchestrator.ts`
    - `runPipeline` running the four stages in order, timing each and appending a `PipelineTraceRecord`
    - Stage 1 text: for files call `tryLocalOpenThaiOcr` (`ok` gives the text, `no_text` rejects, `unavailable` falls back to multimodal media); for pasted text use it directly
    - Stage 1 guard: run `assessRelevance` and the 20,000-character limit before any AI call; `REJECT_*` stops the pipeline without an AI call, `FALLBACK_TO_MULTIMODAL` sends the file as media, `PROCEED` continues
    - Stage 1 AI call: Thai-to-Arabic numeral conversion on a local copy, road alias prompt from `domain-rules.md`, one `callAi` call, trace message with the path used, OCR duration, confidence, pages read of total, and whether text was shortened
    - Stage 2: loader calls, record missing files in trace message, no AI
    - Stage 3: one `callAi` call with Stage 1/2 output, rules, and helper facts; Joint Trenching Order omitted for NORMAL
    - Stage 4: `applyGuardrails`, no AI
    - Non-relevant document: skip stages 2-4 and return Thai not-relevant message
    - Failed stage: stop, return Thai message and full trace; no hardcoded fallback results
    - Provide a hook for extra post-processing steps without changing the four stages
    - _Requirements: 4.1, 4.2, 4.4, 3.3, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 5.14, 5.15, 5.16, 5.17, 5.18, 5.19, 6.4, 7.1, 7.13, 7.14, 7.15, 12.3, 12.6, 14.3_

  - [ ]* 5.4 Write property test for numeral normalization
    - **Property 1: Thai numeral normalization preserves non-numeral content**
    - **Validates: Requirements 5.1**

  - [ ]* 5.5 Write property tests for pipeline structure
    - **Property 5: Pipeline trace completeness and stage ordering**
    - **Property 6: AI call count per stage is fixed**
    - **Property 7: Non-relevant documents skip stages 2-4**
    - **Validates: Requirements 3.3, 4.1, 4.2, 4.4, 5.5, 5.14, 5.15, 5.18, 6.4**

  - [ ]* 5.6 Write property tests for AI interaction
    - **Property 8: Stage 1 output shape and agency grouping**
    - **Property 9: OCR first, multimodal fallback for file input**
    - **Property 10: Malformed AI output fails its stage safely**
    - **Property 23: Joint Trenching Order presence correlates with conflict level**
    - **Property 30: Retry exhaustion fails the stage without crashing**
    - **Validates: Requirements 5.3, 5.4, 5.6, 5.7, 5.8, 5.9, 5.10, 5.12, 5.14, 7.13, 7.14, 7.15, 8.10, 12.3**

- [ ] 6. Case store
  - [x] 6.1 Implement `src/lib/db/caseStore.ts`
    - `saveCase` (masks plan text with `maskPdpa`), `listCases`, `getCase` backed by `data/runtime-cases.json`
    - Create file with `[]` if missing; on invalid JSON return empty list with Thai warning and leave file untouched
    - _Requirements: 13.1, 13.2, 13.4, 13.5, 13.6, 13.7, 13.8_

  - [ ]* 6.2 Write property tests for the case store
    - **Property 32: Case save/read round trip**
    - **Property 33: Case listing and lookup consistency**
    - **Validates: Requirements 13.1, 13.2, 13.6**

  - [ ]* 6.3 Write unit tests for the case store
    - Missing file created with `[]`; corrupt JSON returns `[]` and file is not deleted
    - _Requirements: 13.4, 13.5_

- [ ] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. API routes
  - [x] 8.1 Implement `POST /api/analyze` in `src/app/api/analyze/route.ts`
    - Validate body size (10 MB) and MIME type with Thai errors, call `runPipeline`, call `saveCase`, return `AnalyzeApiResponse`
    - Catch all errors and return `{ errorCode, message }` without stack traces
    - _Requirements: 1.2, 1.4, 12.3, 12.4, 13.1_

  - [x] 8.2 Implement cases routes
    - `src/app/api/cases/route.ts` for listing and `src/app/api/cases/[id]/route.ts` for one case with Thai 404 JSON
    - _Requirements: 13.2, 13.6, 12.4_

  - [x] 8.4 Implement `GET /api/health` in `src/app/api/health/route.ts`
    - Add `HealthResponse` to `src/types/contract.ts`
    - Check OCR (`GET ${OCR_SERVICE_URL}/health`, 1.5-second timeout), AI provider configuration (names of missing env vars only), and presence of the reference files
    - Never include credential values; catch every error and report it in the body
    - _Requirements: 16.1, 16.2_

  - [ ]* 8.3 Write tests for API routes
    - **Property 31: Unhandled API errors never leak stack traces**
    - **Property 34: Unknown case id yields a Thai not-found response**
    - **Property 37: Health endpoint never leaks secrets**
    - **Validates: Requirements 12.4, 13.6, 16.1, 16.2**

- [ ] 9. User interface
  - [x] 9.1 Build Intake components
    - `src/components/IntakeForm.tsx`: textarea, file input (PDF/PNG/JPEG/WebP, 10 MB limit), three demo-sample buttons that only fill the textarea (samples in a local constants file from `demo-test-inputs-planA.md`), empty and invalid-file Thai messages, raw text preview unchanged, submit disabled while running
    - `src/components/StageTracker.tsx`: four stages with waiting/running/completed/failed/skipped status
    - All labels in Thai
    - Keep the typed text and selected file after an error and show a retry button
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 3.1, 3.2, 3.5, 15.1, 15.3, 16.5_

  - [x] 9.2 Build Command View components
    - `src/components/CommandView.tsx`: Road_Location with Thai side/direction labels, color-coded level badge with score and Thai label (red/orange/green/yellow), conflict list, warranty violation highlight, savings with inputs, Pipeline_Trace panel, jurisdiction alert, clarification banner
    - `src/components/OrderLetter.tsx`: open-in-view letter, copy button with Thai confirmation and Thai manual-copy fallback on clipboard failure
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 10.1, 10.2, 10.3, 10.4, 10.5, 15.1, 15.2_

  - [x] 9.3 Wire `src/app/page.tsx`
    - Submit to `/api/analyze`, show stage tracker with optimistic running state then final trace, navigate to Command View on success, show Thai error and stay usable on failure
    - When the result has `isRelevant: false`, stay on the Intake View and show a Thai alert with `notRelevantMessage` and the final stage statuses (stages 2-4 skipped)
    - Show a Thai status indicator from `GET /api/health` (OCR ready or unavailable, AI configured or not)
    - Allow reopening saved cases via `/api/cases` and `/api/cases/[id]`
    - _Requirements: 1.2, 3.3, 3.4, 3.6, 12.5, 13.3, 16.2, 16.3_

  - [ ]* 9.4 Write property tests for Intake behavior
    - **Property 2: Submission gating on document presence**
    - **Property 3: File constraint validation**
    - **Property 4: Demo sample selection never triggers analysis**
    - **Property 35: Plan preview numerals remain unchanged**
    - **Validates: Requirements 1.2, 1.3, 1.4, 2.2, 2.4, 15.3**

  - [ ]* 9.5 Write unit tests for UI components
    - Intake renders textarea, file selector, three demo buttons
    - Command View shows jurisdiction alert and clarification banner
    - Clipboard failure shows Thai fallback message
    - _Requirements: 1.1, 2.1, 9.7, 9.8, 10.4_

- [ ] 10. Demo readiness
  - [x] 10.1 Add `scripts/preflight.mjs` and the `preflight` npm script
    - Plain Node ESM script with no new dependency
    - Check OCR `GET /health` on the configured URL (warning only), AI env variables for the selected provider (error), and the reference files (error)
    - Exit non-zero on errors; print Thai results
    - _Requirements: 16.4_

  - [x] 10.2 Write the demo runbook in `README.md`
    - Start OCR on port 8080, `npm run build` then `npm run start` on port 3000, `npm run preflight`, warm-up run of each sample and demo file, mobile hotspot as network backup
    - _Requirements: 16.6_

  - [x] 10.3 Add demo files to `demo-files/`
    - Copy from `hackathon-prep-pack/downloaded-official-data/demo-stage-ready-files/`: `test-case1-warranty-clash-donmueang.pdf`, `test-case2-joint-trench-rama9-odd-side.pdf`, `test-case3-opposite-side-rama9-even-side.pdf`, `test-case4-irrelevant-coffee-cup.png` (about 110 KB in total)
    - Store no expected or precomputed result for any of them
    - _Requirements: 16.7_

- [ ] 11. UI redesign: Command Map (Dev 3 only, design section 9)
  - Edit only `src/components/**`, `src/app/page.tsx`, `src/app/globals.css`, `src/app/layout.tsx` (fonts). No hardcoded cases, scores, or AI text; with no data, show the empty state
  - Do one sub-task at a time and check it in the browser at 1920×1080 and 390px before starting the next

  - [x] 11.0 Prerequisite (PM, outside the Dev 3 fence)
    - Add `maplibre-gl@^5` and `pmtiles@^4` to `package.json`, run `npm install`
    - Copy `bangkok.pmtiles` to `public/tiles/` and the 4 geojson files to `public/data/` (design 9.1); never copy `cases.geojson` or `cases.ts`
    - Copy the prototype `map-style.ts` to `docs/ui-reference/map-style.reference.ts`
    - Tasks 11.3 and 11.4 are blocked until this is done; 11.1 and 11.2 are not
    - _Requirements: 9.1_

  - [x] 11.1 App shell, tokens, and side switcher
    - Add agency colours, panel shadows, desktop 90% root size, and CityIntro keyframes to `globals.css`
    - `shell/Navbar.tsx`: logo, title "เอกซเรย์ถนน กทม.", tagline, segmented view tabs, search box
    - `shell/SideSwitcher.tsx`: vertical capsule on the right (text size 14/16/18, colour-blind palette, voice read-out) reusing `AccessibilityBar` logic; mobile popover "ก ▾"
    - `shell/Dialog.tsx`: native `<dialog>`, centred modal ≥820px, bottom sheet <820px, focus trap and Esc
    - _Requirements: 15.1, 15.2_

  - [x] 11.2 Intake view restyle
    - `intake/IntakeView.tsx`: two white cards (dropzone + paste-text tab + demo samples | stepper + result); stacked on mobile
    - Restyle `StageTracker`: numbered vertical stepper, status icon and Thai label, `durationMs` in mono, pulse on the running stage only
    - `intake/ResultCard.tsx`: level badge + `conflictScore` (first focus), `savingsEstimateTHB` (second), confidence, road/soi/side, conflict list, "ดูบนแผนที่" button that opens the Command view with this case selected
    - `intake/NoticeBox.tsx`: error with retry, not-relevant notice; keep the existing saved-cases list
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 2.1, 3.1, 3.2, 3.5, 12.5, 15.3_

  - [ ] 11.3 Bangkok map component
    - `map/BangkokRoadMap.tsx` loaded with `next/dynamic` and `ssr:false`; MapLibre + PMTiles protocol; style built in `map/mapStyle.ts` from the reference values
    - Mask, 3-layer province outline, dashed district edges and labels, dynamic `setPadding`/`maxBounds`, zoom control bottom-right, attribution
    - `map/caseGeometry.ts`: case line from the corridor polyline, conflicting-project segments from `otherProjectId` km ranges in the corridor JSON
    - Case lines (2 layers), pill markers, click to select, fly to the selected case; neutral notice if the map cannot start
    - `map/CityIntro.tsx`: one-shot intro, reduced-motion variant
    - _Requirements: 9.1, 9.2, 9.4_

  - [ ] 11.4 Command view panels and data loading
    - In `page.tsx`: load `GET /api/cases`, then each `GET /api/cases/[id]` (max 4 in parallel), per-case failure card with retry; add new results without refetch
    - `command/KpiBar.tsx` (total, CRITICAL, savings in ล้านบาท, NEEDS_CLARIFICATION), `command/Toolbar.tsx`, `command/FilterDialog.tsx` (level + agency group)
    - `command/CaseStrip.tsx`: sorted by score, inline legend, selected card outlined, hidden scrollbar
    - `command/DetailCard.tsx`: level header, road/soi/side/district, score and savings in mono, conflict entries with warranty/PTT/jurisdiction flags, extracted-fields `<details>`, `extensions` key/value block, sticky action bar opening the order letter dialog (reuse `OrderLetter`)
    - Rewrite `CommandView.tsx` to lay these over the map with 16px gaps and no page scroll on desktop
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 10.1, 10.2, 10.3, 10.4, 13.3_

  - [ ] 11.5 Screen states
    - Implement every row of design table 9.7: empty, loading skeletons, API error with partial trace and retry, not relevant, wrong file, NEEDS_CLARIFICATION without an order button, map failure fallback
    - Keep `ResultViewBoundary` and `error.tsx` around both views
    - _Requirements: 1.4, 8.9, 9.8, 12.3, 12.5_

  - [ ] 11.6 Responsive, accessibility, and stage check
    - Desktop ≥820px: `h-dvh`, no page scroll, `scrollWidth` equals the viewport; mobile <820px: map 420px, panels stacked
    - Keyboard: tabs, CaseStrip cards, map markers, dialogs all reachable with visible focus; every colour paired with a Thai label or icon; AA contrast in both palettes
    - Check at 1920×1080 with text size 18 that nothing overflows; `grep -ri "mock\|fixture\|sample" src/components` finds no AI results
    - _Requirements: 15.1, 15.2_

- [ ] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests validate universal correctness properties; unit tests cover examples and edge cases
- Task 5.1 adds a small helper module not named in the design so that Properties 14-22 are testable without live AI calls
- Requirement 14.1 (on-site requirement from `product.md`) is intentionally out of scope

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2.1", "3.1", "4.1", "4.3", "4.5", "5.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "3.2", "3.3", "3.4", "4.2", "4.4", "4.6", "5.2", "5.3", "6.1"] },
    { "id": 4, "tasks": ["5.4", "5.5", "5.6", "6.2", "6.3"] },
    { "id": 5, "tasks": ["7"] },
    { "id": 6, "tasks": ["8.1", "8.2", "8.4", "9.1", "9.2"] },
    { "id": 7, "tasks": ["8.3", "9.3"] },
    { "id": 8, "tasks": ["9.4", "9.5"] },
    { "id": 9, "tasks": ["10.1", "10.2", "10.3"] },
    { "id": 10, "tasks": ["11.0", "11.1"] },
    { "id": 11, "tasks": ["11.2", "11.3"] },
    { "id": 12, "tasks": ["11.4"] },
    { "id": 13, "tasks": ["11.5"] },
    { "id": 14, "tasks": ["11.6"] },
    { "id": 15, "tasks": ["12"] }
  ]
}
```
