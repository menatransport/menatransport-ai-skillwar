# Requirements Document

## Introduction

BKK Roadwork & Utility Conflict X-Ray is a local-run web MVP (Next.js, TypeScript, Tailwind CSS) for civil engineers and excavation-permit officers of the Bangkok Metropolitan Administration (BMA) and the 50 district offices. The user submits a new roadwork or utility plan as text, PDF, or image. The system runs a 4-stage AI pipeline that extracts and normalizes the road location, retrieves reference corridors and existing projects, analyzes spatial and temporal conflicts with Thai-language reasoning, and applies safety guardrails. The result is shown in a Command View with a conflict severity score, estimated repair-cost savings, and a one-click Thai Joint Trenching Order draft.

The MVP has two views, no login, and no precomputed outcome data. All reference rules come from the steering files `product.md`, `tech.md`, and `domain-rules.md`.

## Glossary

- **X-Ray_System**: The complete BKK Roadwork & Utility Conflict X-Ray web application.
- **Intake_View**: Screen 1, where the user submits a plan document and watches pipeline progress.
- **Command_View**: Screen 2, where the user reviews extracted locations, conflicts, savings, and the order draft.
- **Orchestrator**: The module `src/lib/ai/orchestrator.ts` that runs the four pipeline stages in sequence.
- **Stage_1_Extractor**: The `extractAndNormalizePlan` stage (pre-processing plus AI call #1).
- **Stage_2_Retriever**: The `retrieveCorridorAndProjects` stage (deterministic code retrieval, no AI).
- **Stage_3_Analyzer**: The `analyzeConflictAndSynthesizeOrder` stage (AI call #2).
- **Stage_4_Guardrail**: The `applyPostProcessGuardrails` stage (validation and safety).
- **AI_Client**: The provider adapter in `src/lib/ai/client.ts`.
- **OCR_Service**: The local OpenThai 2.2 CPU OCR HTTP service (`POST /ocr`, default `http://127.0.0.1:8080`) that reads Thai text from PDF and image files. It is optional at run time.
- **Relevance_Pre_Check**: A deterministic check in Stage 1 that runs on the text read from the document (OCR text or pasted text) before the AI_Client is called. It counts distinct Thai roadwork and official-request keywords and decides whether to proceed, reject, or fall back to multimodal input.
- **Reference_Loader**: The module that reads static reference files from `src/data/reference/`.
- **Reference_Data**: Static files in `src/data/reference/`: the warranty-road CSV, the district registered-road CSV, `bkk-50-districts.json`, and `bkk-road-corridors.json`.
- **Case_Store**: The persistence module in `src/lib/db/` that saves analyzed cases to `data/runtime-cases.json`.
- **Contract_Types**: The shared TypeScript interfaces in `src/types/contract.ts`.
- **Pipeline_Trace**: An ordered list of per-stage records (stage name, status, duration in milliseconds, message) returned with every analysis.
- **Plan_Document**: User-submitted input: pasted text, a PDF file, or an image file describing a roadwork or utility project.
- **Road_Location**: The five extracted fields `canonicalRoadId`, `soiRange`, `landmarkStart`, `landmarkEnd`, `roadSide`.
- **Landmarks_Chain**: The ordered list of landmarks with kilometer positions for one road (`landmarksChainKm`) in `bkk-road-corridors.json`.
- **Conflict_Level**: One of `CRITICAL` (score 75–100), `HIGH` (50–74), `NORMAL` (0–49), or `NEEDS_CLARIFICATION`.
- **Conflict_Score**: An integer from 0 to 100.
- **Extraction_Confidence**: A number from 0 to 100 giving the Stage_1_Extractor's confidence in the Road_Location.
- **Direct_Spatial_Overlap**: Two projects on the same side of the same road, or on the central carriageway, whose road segments overlap by 100 meters or more.
- **Joint_Trenching_Order**: A Thai-language official letter drafted by the Stage_3_Analyzer that orders merged excavation of overlapping projects.
- **Savings_Estimate**: The estimated repair cost avoided, computed with the formula in `domain-rules.md` section 4.
- **PDPA_Masking**: Replacement of Thai mobile numbers and 13-digit national ID numbers in output with masked forms.
- **Demo_Sample**: A sample Plan_Document text that fills the input box only.
- **Warranty_Period**: The 24-month period after a road is resurfaced, during which excavation triggers a CRITICAL conflict.

## Requirements

### Requirement 1: Plan Document Intake

**User Story:** As a permit officer, I want to submit a project document as text, PDF, or image, so that the system can check the plan before I approve an excavation permit.

#### Acceptance Criteria

1. THE Intake_View SHALL provide a text area for pasted Plan_Document text and a file selector that accepts PDF, PNG, JPEG, and WebP files.
2. WHEN the user submits a Plan_Document, THE X-Ray_System SHALL send the content to the analysis API route and start the Orchestrator.
3. IF the user submits with empty text and no file, THEN THE Intake_View SHALL display a Thai message asking for a document and SHALL NOT call the analysis API route.
4. IF the submitted file exceeds 10 MB or has an unsupported type, THEN THE Intake_View SHALL display a Thai message naming the limit or the accepted types and SHALL NOT call the analysis API route.
5. THE X-Ray_System SHALL operate without any login, sign-up, or authentication step.

### Requirement 2: Demo Samples Without Precomputed Results

**User Story:** As a presenter, I want to load sample documents into the input box, so that I can demonstrate the system quickly with real analysis.

#### Acceptance Criteria

1. THE Intake_View SHALL offer Demo_Sample buttons for the three cases in `plan-A-roadwork-conflict/demo-test-inputs-planA.md`.
2. WHEN the user selects a Demo_Sample, THE Intake_View SHALL place the sample text in the input text area and SHALL NOT start analysis.
3. THE X-Ray_System SHALL store no precomputed conflict level, score, savings figure, or order text for any Demo_Sample.
4. WHEN a Demo_Sample is submitted, THE X-Ray_System SHALL process the sample through the same pipeline as any other Plan_Document.

### Requirement 3: Live Pipeline Progress

**User Story:** As a user, I want to see each AI stage progress live, so that I know what the system is doing.

#### Acceptance Criteria

1. WHILE an analysis is running, THE Intake_View SHALL display the four stages in order with a status of waiting, running, completed, failed, or skipped for each.
2. WHEN a stage changes status, THE Intake_View SHALL update the displayed status of that stage.
3. WHEN an analysis finishes, THE X-Ray_System SHALL return a Pipeline_Trace containing one record for each of the four stages, including stages with status skipped.
4. WHEN an analysis completes successfully, THE X-Ray_System SHALL navigate the user to the Command_View showing that analysis.
5. WHILE an analysis is running, THE Intake_View SHALL disable the submit control.
6. WHEN the analysis result has `isRelevant` false, THE Intake_View SHALL stay on the Intake_View, SHALL display the Thai not-relevant message as an alert, SHALL show the final status of the four stages, and SHALL remain usable for another submission.

### Requirement 4: Four-Stage Pipeline Structure

**User Story:** As a technical lead, I want a strict four-stage orchestration, so that each stage can be verified and traced on its own.

#### Acceptance Criteria

1. THE Orchestrator SHALL execute Stage_1_Extractor, Stage_2_Retriever, Stage_3_Analyzer, and Stage_4_Guardrail in that order.
2. THE Orchestrator SHALL invoke the AI_Client exactly once in Stage_1_Extractor (zero times when the Relevance_Pre_Check rejects the document) and exactly once in Stage_3_Analyzer (when Stage 3 runs), and SHALL NOT invoke the AI_Client in Stage_2_Retriever or Stage_4_Guardrail.
3. THE X-Ray_System SHALL define all request, response, and pipeline data interfaces in Contract_Types and SHALL import them from that file in every API route and UI component.
4. WHEN a stage completes, THE Orchestrator SHALL append a record with the stage name, status, and duration in milliseconds to the Pipeline_Trace.

### Requirement 5: Stage 1 Extraction and Normalization

**User Story:** As a permit officer, I want location text written in many styles converted to a standard road reference, so that overlaps can be found even when agencies name places differently.

#### Acceptance Criteria

1. WHEN a Plan_Document is received, THE Stage_1_Extractor SHALL convert Thai numerals (๐–๙) in the text to Arabic numerals before calling the AI_Client.
2. WHEN the AI_Client is called in Stage 1, THE Stage_1_Extractor SHALL include the road alias list defined in `domain-rules.md` section 2, including the mappings to `ถนนประดิษฐ์มนูธรรม`, `ถนนพระรามที่ 9`, and `ถนนอโศกมนตรี`.
3. THE Stage_1_Extractor SHALL return `isRelevant`, the Road_Location, the Extraction_Confidence, the project agency, the project period, and the budget.
4. THE Stage_1_Extractor SHALL map the project agency to one of the seven agency groups defined in `domain-rules.md` section 1.
5. IF `isRelevant` is false, THEN THE Orchestrator SHALL stop the pipeline, mark Stages 2 to 4 as skipped, and return a polite Thai message stating that the document is not a construction or utility plan.
6. WHERE the Plan_Document is an image or PDF, THE Stage_1_Extractor SHALL first send the file to the OCR_Service and, when the OCR_Service returns non-empty text, SHALL pass that text (with Thai numerals converted to Arabic numerals) to the AI_Client instead of the file.
7. IF the OCR_Service is unreachable, does not answer within 8 seconds, or returns an error or an invalid response, THEN THE Stage_1_Extractor SHALL pass the file to the AI_Client as multimodal input and SHALL NOT fail the stage because of the OCR_Service.
8. WHEN Stage 1 processes an image or PDF, THE Stage_1_Extractor SHALL record in the Pipeline_Trace message which path was used (OCR_Service or multimodal fallback) and, for the OCR_Service path, the OCR duration, average confidence, and the number of pages read out of the total pages in the document.
9. THE Stage_1_Extractor SHALL invoke the AI_Client exactly once regardless of which path was used, except when the Relevance_Pre_Check rejects the document, in which case it SHALL NOT invoke the AI_Client.
10. WHEN the OCR_Service path is used, THE Stage_1_Extractor SHALL pass the AI_Client the OCR text organized by page with a page marker before each page, with Thai numerals converted to Arabic numerals and no page-separator noise from the OCR_Service.
11. WHEN the OCR_Service read fewer pages than the document contains, THE Stage_1_Extractor SHALL state that fact in the Pipeline_Trace message.
12. IF the AI_Client returns output that does not match the Stage 1 schema, THEN THE Stage_1_Extractor SHALL report a failed stage with a Thai error message.
13. WHEN Stage 1 has document text (text read by the OCR_Service, or pasted text), THE Stage_1_Extractor SHALL run the Relevance_Pre_Check before calling the AI_Client. The check SHALL count the distinct roadwork and official-request keywords (for example road, soi, sidewalk, excavation, pipe, utility agency, project, budget, announcement) found in the text, ignoring whitespace so that OCR spacing does not hide matches.
14. IF the OCR_Service answers successfully but finds no text in the file, THEN THE Stage_1_Extractor SHALL NOT call the AI_Client and SHALL reject the document with a Thai message that no readable text was found and a clearer file is needed.
15. IF the text contains no keyword and either the text was pasted or the OCR average confidence is 50 percent or higher, THEN THE Stage_1_Extractor SHALL NOT call the AI_Client and SHALL reject the document with a Thai message that it is not a construction, road, or utility plan.
16. IF the text came from the OCR_Service with an average confidence below 50 percent and contains no keyword, THEN THE Stage_1_Extractor SHALL NOT reject the document and SHALL pass the file to the AI_Client as multimodal input so that the AI_Client decides `isRelevant`.
17. IF the text contains at least one keyword, THEN THE Relevance_Pre_Check SHALL NOT reject the document, and `isRelevant` SHALL be decided by the AI_Client as in criterion 5.
18. WHEN the Relevance_Pre_Check rejects a document, THE Orchestrator SHALL record Stage 1 as completed with a trace message that names the reason and states that the AI_Client was not called, SHALL mark Stages 2 to 4 as skipped, and SHALL return a result with `isRelevant` false and the Thai message.
19. THE Stage_1_Extractor SHALL remove control characters from the document text and SHALL limit the text sent to the AI_Client to 20,000 characters, and SHALL state in the Pipeline_Trace message when the text was shortened.

### Requirement 6: Stage 2 Deterministic Retrieval

**User Story:** As a civil engineer, I want conflicts compared against real reference data, so that results rest on facts and not on AI guesses.

#### Acceptance Criteria

1. WHEN Stage 2 starts, THE Stage_2_Retriever SHALL load the Landmarks_Chain for the extracted `canonicalRoadId` from `bkk-road-corridors.json` through the Reference_Loader.
2. WHEN Stage 2 starts, THE Stage_2_Retriever SHALL retrieve warranty-road records and district registered-road records that match the extracted road and district.
3. THE Stage_2_Retriever SHALL retrieve the BMA reference repair costs (650 THB per square meter asphalt, 1,200 THB per square meter reinforced concrete or new-standard sidewalk, 150,000 THB per project-kilometer traffic management).
4. THE Stage_2_Retriever SHALL execute without calling the AI_Client.
5. IF a Reference_Data file is missing or unreadable, THEN THE Reference_Loader SHALL return an empty result for that file, and THE Stage_2_Retriever SHALL record in the Pipeline_Trace which file was missing.
6. IF the `canonicalRoadId` has no entry in `bkk-road-corridors.json`, THEN THE Stage_2_Retriever SHALL return an empty Landmarks_Chain and SHALL NOT generate substitute landmarks.
7. THE Reference_Loader SHALL read the warranty-road CSV and district registered-road CSV using the column structure described in `domain-rules.md`.
8. THE X-Ray_System SHALL include `bkk-road-corridors.json` in `src/data/reference/`, copied from `plan-A-roadwork-conflict/reference-data/`.
9. THE Reference_Loader SHALL read Reference_Data from `src/data/reference/` and SHALL keep it separate from runtime case storage.

### Requirement 7: Stage 3 Conflict Analysis

**User Story:** As a civil engineer, I want the system to calculate overlap and urgency on the same road and side, so that I can decide whether to approve, reschedule, or merge excavations.

#### Acceptance Criteria

1. WHEN Stage 3 starts, THE Stage_3_Analyzer SHALL call the AI_Client once with the Stage 1 result, the Landmarks_Chain, the retrieved projects, and the rules from `domain-rules.md`.
2. THE Stage_3_Analyzer SHALL express the new project and each existing project as kilometer ranges on the Landmarks_Chain and SHALL return the overlap length in meters.
3. WHEN two projects are on the same side or the central carriageway and overlap by 100 meters or more, THE Stage_3_Analyzer SHALL classify the pair as Direct_Spatial_Overlap.
4. WHEN two projects are on opposite sides (odd-numbered soi side versus even-numbered soi side) of the same road segment, THE Stage_3_Analyzer SHALL classify the pair as not directly overlapping and SHALL include a cumulative traffic bottleneck warning if both lanes are closed in the same period.
5. WHEN the planned excavation falls on a road within its Warranty_Period, THE Stage_3_Analyzer SHALL assign Conflict_Level `CRITICAL`.
6. WHEN the planned excavation is on the same side as another project and the two projects are 6 months apart or less, THE Stage_3_Analyzer SHALL assign Conflict_Level `CRITICAL` and recommend Joint Trenching.
7. WHEN the planned excavation is on the same side as another project and the two projects are more than 6 months and up to 12 months apart, THE Stage_3_Analyzer SHALL assign Conflict_Level `HIGH`.
8. WHEN the road is under the authority of the Department of Highways, the Department of Rural Roads, or the Expressway Authority of Thailand, THE Stage_3_Analyzer SHALL assign at least Conflict_Level `HIGH` and SHALL add a jurisdiction alert for cross-agency coordination.
9. WHEN the excavation depth exceeds 1.2 meters and the route overlaps a PTT high-pressure gas pipeline, THE Stage_3_Analyzer SHALL assign Conflict_Level `CRITICAL` and SHALL require PTT engineers to mark the pipeline before excavation.
10. WHEN the excavation overlaps an MRTA tunnel structure, THE Stage_3_Analyzer SHALL assign Conflict_Level `CRITICAL`.
11. WHEN no overlapping project is found on the same road side and kilometer range, THE Stage_3_Analyzer SHALL assign Conflict_Level `NORMAL` with a Conflict_Score from 0 to 49.
12. THE Stage_3_Analyzer SHALL compute the Savings_Estimate as (overlap length in meters × 2.5 meters × repair cost per square meter) plus the avoided repeat traffic-management and excavation cost.
13. THE Stage_3_Analyzer SHALL draft a Joint_Trenching_Order in Thai that names the agencies, road, kilometer range, overlap length, and Savings_Estimate.
14. WHEN the Conflict_Level is `NORMAL`, THE Stage_3_Analyzer SHALL omit the Joint_Trenching_Order.
15. IF the AI_Client returns output that does not match the Stage 3 schema, THEN THE Stage_3_Analyzer SHALL report a failed stage with a Thai error message.
16. THE division of work in Stage 3 SHALL be: the AI_Client places the new work on the Landmarks_Chain as a kilometer range and reads from the document whether the road belongs to another agency, whether the work meets a PTT gas pipeline or an MRTA structure, and the wording of the order; the code SHALL compute the overlaps, time gaps, warranty status, Conflict_Level, Conflict_Score, and Savings_Estimate from the Reference_Data and the kilometer range.
17. IF the Landmarks_Chain has fewer than two landmarks, THEN THE Orchestrator SHALL NOT call the AI_Client in Stage 3 and SHALL return Conflict_Level `NEEDS_CLARIFICATION`.
18. IF the AI_Client cannot place the work, or returns a kilometer range outside the Landmarks_Chain, THEN THE Stage_3_Analyzer SHALL return Conflict_Level `NEEDS_CLARIFICATION` and SHALL NOT compute overlaps.
19. THE Stage_3_Analyzer SHALL have the AI_Client write the Joint_Trenching_Order with placeholder tokens for the agencies, kilometer range, overlap length, and Savings_Estimate, and the code SHALL replace the tokens with the computed values, so that the numbers in the letter always equal the numbers on screen.
20. WHEN the excavation depth is above 1.2 meters or not stated, and the document says the work meets a PTT high-pressure gas pipeline, THE Stage_3_Analyzer SHALL treat the depth condition as met.

### Requirement 8: Stage 4 Guardrails and PDPA Masking

**User Story:** As a data protection officer, I want personal data masked and uncertain results flagged, so that the system neither leaks personal data nor issues unfounded orders.

#### Acceptance Criteria

1. THE Stage_4_Guardrail SHALL validate that the Conflict_Score is an integer from 0 to 100 and that the Savings_Estimate is not negative.
2. IF the Conflict_Score is outside 0 to 100, THEN THE Stage_4_Guardrail SHALL clamp the value into that range and record the correction in the Pipeline_Trace.
3. IF the Savings_Estimate is negative, THEN THE Stage_4_Guardrail SHALL set the value to 0 and record the correction in the Pipeline_Trace.
4. THE Stage_4_Guardrail SHALL ensure that the Conflict_Level matches the Conflict_Score band, except for `NEEDS_CLARIFICATION`.
5. THE Stage_4_Guardrail SHALL replace each Thai mobile number in every output field, such as `081-234-5678`, with a masked form such as `081-XXX-XXXX`.
6. THE Stage_4_Guardrail SHALL replace each 13-digit national ID number in every output field with a fully masked form.
7. IF the Extraction_Confidence is below 60, THEN THE Stage_4_Guardrail SHALL set the Conflict_Level to `NEEDS_CLARIFICATION`.
8. IF the Plan_Document gives no soi range and no landmark, THEN THE Stage_4_Guardrail SHALL set the Conflict_Level to `NEEDS_CLARIFICATION`.
9. WHEN the Conflict_Level is `NEEDS_CLARIFICATION`, THE Stage_4_Guardrail SHALL remove any suspension recommendation and SHALL add a Thai request for a kilometer-level location diagram.
10. WHEN the Conflict_Level is `NEEDS_CLARIFICATION`, THE Stage_4_Guardrail SHALL remove the Joint_Trenching_Order.

### Requirement 9: Command View Presentation

**User Story:** As a permit officer, I want one screen showing the location, conflicts, savings, and order, so that I can decide quickly.

#### Acceptance Criteria

1. THE Command_View SHALL display the normalized Road_Location including `canonicalRoadId`, `soiRange`, `landmarkStart`, `landmarkEnd`, and `roadSide`, with odd/even soi side and inbound/outbound direction labeled in Thai.
2. THE Command_View SHALL display the Conflict_Level using red for `CRITICAL`, orange for `HIGH`, green for `NORMAL`, and yellow for `NEEDS_CLARIFICATION`, together with the Conflict_Score and a Thai text label.
3. THE Command_View SHALL list each detected conflict with the other project, overlap length in meters, time gap in months, and the rule applied.
4. WHERE a conflict involves a road within its Warranty_Period, THE Command_View SHALL highlight that conflict as a warranty violation.
5. THE Command_View SHALL display the Savings_Estimate in Thai baht and the inputs used to compute it.
6. THE Command_View SHALL display the Pipeline_Trace with per-stage status and duration.
7. WHERE the result contains a jurisdiction alert, THE Command_View SHALL display the alert naming the owning agency.
8. WHEN the Conflict_Level is `NEEDS_CLARIFICATION`, THE Command_View SHALL display the Thai clarification request.

### Requirement 10: Joint Trenching Order Draft

**User Story:** As a permit officer, I want a ready Thai letter in one click, so that I can send it to the agencies to merge excavations.

#### Acceptance Criteria

1. WHERE the result contains a Joint_Trenching_Order, THE Command_View SHALL show a button that opens the order in a Thai on-screen letter.
2. WHEN the user clicks the order button, THE Command_View SHALL display the letter within the same view without a page reload.
3. WHEN the user clicks the copy button, THE Command_View SHALL copy the full letter text to the clipboard and display a Thai confirmation.
4. IF the clipboard write fails, THEN THE Command_View SHALL display a Thai message asking the user to select and copy the text manually.
5. THE Command_View SHALL display the order text with PDPA_Masking already applied.

### Requirement 11: AI Provider Adapter

**User Story:** As a developer, I want to switch the AI provider through configuration, so that the demo is not blocked by one provider.

#### Acceptance Criteria

1. THE AI_Client SHALL use Google Gemini as the default provider, with `gemini-4-hydrogen` as the main model and `gemini-3.5-flash-lite` as the fast fallback model, both changeable through environment variables.
2. THE AI_Client SHALL isolate each provider behind one adapter function, so that another provider (Amazon Bedrock, OpenAI, Anthropic) can be added without changing the Orchestrator. WHERE `AI_PROVIDER` names a provider that is not implemented, THE AI_Client SHALL return a Thai configuration error.
3. THE AI_Client SHALL accept text input and image or PDF page input.
4. THE AI_Client SHALL read provider selection, model names, fast fallback model name, and credentials only from environment variables.
5. IF a required environment variable for the selected provider is missing, THEN THE AI_Client SHALL return a configuration error with a Thai message that names the missing variable and SHALL NOT expose credentials.
6. THE X-Ray_System SHALL keep `.env.local` out of version control.

### Requirement 12: Timeout, Retry, and Error Handling

**User Story:** As a presenter, I want failures handled politely, so that the screen never goes blank during a live demo.

#### Acceptance Criteria

1. WHEN an AI call in a stage exceeds 15 seconds, THE AI_Client SHALL cancel the call.
2. WHEN an AI call times out or fails, THE AI_Client SHALL retry once with the fast fallback model.
3. IF the retry also fails, THEN THE Orchestrator SHALL mark that stage as failed and SHALL return a JSON error result with a Thai message and the Pipeline_Trace.
4. IF any API route raises an unhandled error, THEN THE API route SHALL return a JSON response with an error code and a Thai message and SHALL NOT include a stack trace.
5. WHEN the API returns an error, THE Intake_View SHALL display the Thai message and SHALL remain usable for another submission.
6. THE X-Ray_System SHALL NOT return any hardcoded or predefined AI result in place of a failed stage.

### Requirement 13: Case Persistence

**User Story:** As a permit officer, I want analyzed cases saved, so that I can reopen them later.

#### Acceptance Criteria

1. WHEN an analysis completes, THE Case_Store SHALL save the case, including the Plan_Document text, result, and timestamp, to `data/runtime-cases.json`.
2. THE X-Ray_System SHALL provide an API route under `src/app/api/cases/` that lists saved cases and returns one case by identifier.
3. WHEN the user opens a saved case, THE Command_View SHALL display the stored result.
4. IF `data/runtime-cases.json` is missing, THEN THE Case_Store SHALL create the file with an empty list.
5. IF `data/runtime-cases.json` contains invalid JSON, THEN THE Case_Store SHALL return an empty list and a Thai warning, and SHALL NOT delete the file.
6. IF the identifier of a requested case does not exist, THEN THE API route SHALL return a not-found JSON response with a Thai message.
7. THE Case_Store SHALL store only results that the pipeline computed from user input.
8. THE Case_Store SHALL mask phone and national ID numbers in the stored Plan_Document text with the same masking rules as Stage_4_Guardrail.

### Requirement 14: Extensibility for Open Requirements

**User Story:** As a project owner, I want the system open to a requirement still to be announced, so that late additions do not need a rewrite.

#### Acceptance Criteria

1. THE X-Ray_System SHALL keep the additional on-site requirement from `product.md` section 3 out of scope, because its content is not yet defined.
2. THE Contract_Types SHALL include an optional extensions field in the analysis result for future data.
3. THE Orchestrator SHALL accept additional stage-independent post-processing steps without changing the four defined stages.

### Requirement 15: Thai-Language Interface

**User Story:** As a BMA officer, I want a Thai interface, so that I can use the system without translation.

#### Acceptance Criteria

1. THE Intake_View and THE Command_View SHALL display all labels, statuses, messages, and generated letters in Thai.
2. WHEN a stage returns text for display, THE X-Ray_System SHALL show Thai text for user-facing fields.
3. THE X-Ray_System SHALL display Thai numerals and Arabic numerals in the source text unchanged in the Plan_Document preview.

### Requirement 16: Demo Readiness and Service Health

**User Story:** As a presenter, I want to know before going on stage that every service is ready and to run the demo in the most stable mode, so that nothing fails in front of the audience.

#### Acceptance Criteria

1. THE X-Ray_System SHALL provide `GET /api/health` that returns, as JSON, whether the OCR_Service is reachable (checked with a 1.5-second timeout), whether the selected AI provider is fully configured together with the names of any missing environment variables, and the names of any missing Reference_Data files.
2. THE `GET /api/health` response SHALL NOT contain credential values and SHALL NOT return a stack trace when a check fails.
3. THE Intake_View SHALL show a Thai status indicator built from the health response: OCR ready, or OCR unavailable (files are then read by the AI and may take longer), and AI configured or not configured.
4. THE X-Ray_System SHALL provide an `npm run preflight` script that performs the same checks from the terminal, exits with a non-zero code when the AI configuration or a Reference_Data file is missing, and reports an unreachable OCR_Service as a warning only.
5. IF an analysis fails, THEN THE Intake_View SHALL keep the user's text and selected file and SHALL offer a retry control.
6. THE project README SHALL contain a demo runbook: start the OCR_Service on port 8080, run the app in production mode (`npm run build`, then `npm run start`) on port 3000, run `npm run preflight`, run each demo sample and demo file once before presenting to warm the OCR model and the AI connection, and keep a mobile hotspot as a network backup.
7. THE repository SHALL include four demo files in `demo-files/` (three PDF plan documents and one irrelevant image) for demonstrating the OCR path and the relevance guard with real analysis, and SHALL store no precomputed result for them.
