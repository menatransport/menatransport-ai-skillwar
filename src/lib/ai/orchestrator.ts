import { loadCorridors, retrieveReference } from "@/lib/reference/loader";
import { toArabicDigits } from "@/lib/text/thaiNumerals";
import {
  STAGE_ORDER,
  type AnalysisResult,
  type PipelineTraceRecord,
  type Stage1Result,
  type Stage2Result,
  type Stage3Result,
  type StageName,
  type SupportedMimeType,
} from "@/types/contract";
import { callAi, thinkingForStage, type AiFailureKind } from "./client";
import { analyzeConflicts } from "./conflictMath";
import { applyGuardrails, buildNotRelevantResult, maskPdpa } from "./guardrails";
import { tryLocalOpenThaiOcr } from "./ocr";
import { fillOrderLetter } from "./orderLetter";
import { buildStage1Request, buildStage3Request, type CorridorChoice } from "./prompts";
import { assessRelevance, NOT_ROADWORK_MESSAGE_TH, NO_TEXT_MESSAGE_TH, prepareDocumentText } from "./relevanceGuard";
import { stage1OutputSchema, stage3OutputSchema } from "./schemas";

/**
 * The four-stage pipeline.
 *   1. extractAndNormalizePlan      OCR (optional) + relevance guard + AI call #1
 *   2. retrieveCorridorAndProjects  reference files, no AI
 *   3. analyzeConflictAndSynthesizeOrder  AI call #2 places the work on the road, code computes the conflicts
 *   4. applyPostProcessGuardrails   validation and PDPA masking, no AI
 * runPipeline never throws. Every outcome carries a full four-record trace.
 */

export interface PipelineInput {
  text?: string;
  file?: { mimeType: SupportedMimeType; base64: string };
}

export type PipelineOutcome =
  | { ok: true; result: AnalysisResult; pipelineTrace: PipelineTraceRecord[]; planText: string }
  | { ok: false; errorCode: string; message: string; pipelineTrace: PipelineTraceRecord[]; planText: string };

/** Extra step run after Stage 4 (Requirement 14.3). A step that throws is ignored. */
export type PostProcessor = (result: AnalysisResult) => AnalysisResult | Promise<AnalysisResult>;

export interface PipelineDeps {
  callAi?: typeof callAi;
  ocr?: typeof tryLocalOpenThaiOcr;
  retrieve?: typeof retrieveReference;
  corridors?: () => CorridorChoice[];
  postProcessors?: PostProcessor[];
  now?: () => number;
  env?: NodeJS.ProcessEnv;
}

const ERROR_CODE: Record<AiFailureKind, string> = {
  config: "AI_NOT_CONFIGURED",
  timeout: "AI_TIMEOUT",
  provider: "AI_UNAVAILABLE",
  invalid_output: "AI_BAD_OUTPUT",
};

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DOCUMENT_EXCERPT_CHARS = 6000;

function monthOrNull(value: string | null): string | null {
  return value !== null && MONTH_PATTERN.test(value) ? value : null;
}

function defaultCorridors(): CorridorChoice[] {
  return loadCorridors().data.map((c) => ({
    canonicalRoadId: c.canonicalRoadId,
    roadNameStandard: c.roadNameStandard,
    aliases: c.aliases,
    districts: c.districts,
  }));
}

export async function runPipeline(input: PipelineInput, deps: PipelineDeps = {}): Promise<PipelineOutcome> {
  const trace: PipelineTraceRecord[] = [];
  const ctx = { planText: "" };
  try {
    return await execute(input, deps, trace, ctx);
  } catch (error) {
    console.error("[pipeline] unexpected error", error instanceof Error ? error.name : typeof error);
    return fail(trace, ctx, "INTERNAL_ERROR", "ระบบวิเคราะห์ขัดข้องโดยไม่คาดคิด กรุณาลองใหม่อีกครั้ง");
  }
}

/** Adds a skipped record for every stage that has none, in the fixed order. */
function completeTrace(trace: PipelineTraceRecord[]): PipelineTraceRecord[] {
  const byStage = new Map<StageName, PipelineTraceRecord>(trace.map((r) => [r.stage, r]));
  return STAGE_ORDER.map((stage) => byStage.get(stage) ?? { stage, status: "skipped", durationMs: 0 });
}

function fail(trace: PipelineTraceRecord[], ctx: { planText: string }, errorCode: string, message: string): PipelineOutcome {
  return { ok: false, errorCode, message, pipelineTrace: completeTrace(trace), planText: ctx.planText };
}

async function execute(
  input: PipelineInput,
  deps: PipelineDeps,
  trace: PipelineTraceRecord[],
  ctx: { planText: string },
): Promise<PipelineOutcome> {
  const now = deps.now ?? Date.now;
  const ai = deps.callAi ?? callAi;
  const ocr = deps.ocr ?? tryLocalOpenThaiOcr;
  const retrieve = deps.retrieve ?? retrieveReference;
  const env = deps.env ?? process.env;
  const record = (stage: StageName, status: PipelineTraceRecord["status"], started: number, message?: string) => {
    trace.push({ stage, status, durationMs: Math.max(0, now() - started), message });
  };
  const done = (result: AnalysisResult): PipelineOutcome => ({ ok: true, result, pipelineTrace: completeTrace(trace), planText: ctx.planText });

  // ------------------------------------------------------------------ Stage 1
  let started = now();
  const notes: string[] = [];
  const pasted = input.text?.trim() ?? "";
  let ocrText = "";
  let ocrConfidence: number | undefined;
  let sendFile = false;

  if (input.file) {
    const ocrResult = await ocr(input.file);
    if (ocrResult.status === "ok") {
      ocrText = ocrResult.text;
      ocrConfidence = ocrResult.confidencePct;
      notes.push(`อ่านไฟล์ด้วย OpenThai OCR ${Math.round(ocrResult.durationMs)} ms ความมั่นใจ ${ocrResult.confidencePct}% อ่าน ${ocrResult.pagesRead}/${ocrResult.totalPages} หน้า`);
      if (ocrResult.pagesRead < ocrResult.totalPages) notes.push("เอกสารมีหลายหน้า ระบบอ่านเฉพาะหน้าแรกๆ");
    } else if (ocrResult.status === "no_text") {
      notes.push("OCR ไม่พบข้อความในไฟล์");
      if (!pasted) {
        record("extractAndNormalizePlan", "completed", started, `${notes.join(" | ")} | ไม่เรียก AI`);
        return done(buildNotRelevantResult(NO_TEXT_MESSAGE_TH));
      }
    } else {
      sendFile = true;
      notes.push(`ใช้ OCR ไม่ได้ (${ocrResult.reason}) จึงส่งไฟล์ให้ AI อ่านโดยตรง`);
    }
  }

  const prepared = prepareDocumentText([ocrText, pasted].filter(Boolean).join("\n\n"));
  if (prepared.truncated) notes.push("ข้อความยาวเกินกำหนด ตัดเหลือ 20,000 ตัวอักษร");
  const documentText = prepared.text;
  ctx.planText = documentText || (input.file ? "[ไฟล์แนบ ส่งให้ AI อ่านโดยตรง]" : "");

  if (!sendFile) {
    const verdict = assessRelevance({
      text: documentText,
      source: ocrText && !pasted ? "OCR" : "PASTED",
      ocrConfidencePct: ocrText && !pasted ? ocrConfidence : undefined,
    });
    if (verdict.verdict === "REJECT_NOT_ROADWORK" || verdict.verdict === "REJECT_NO_TEXT") {
      const reason = verdict.verdict === "REJECT_NO_TEXT" ? "ไม่มีข้อความ" : "ไม่พบคำที่เกี่ยวกับงานก่อสร้างหรือถนนเลย";
      record("extractAndNormalizePlan", "completed", started, `${[...notes, reason].join(" | ")} | ตัดทิ้งก่อนเรียก AI`);
      return done(buildNotRelevantResult(verdict.messageTh ?? NOT_ROADWORK_MESSAGE_TH));
    }
    if (verdict.verdict === "FALLBACK_TO_MULTIMODAL" && input.file) {
      sendFile = true;
      notes.push("OCR มั่นใจต่ำและไม่พบคำเกี่ยวกับงานถนน จึงส่งไฟล์ให้ AI ตัดสินเอง");
    }
  }

  // Phone and ID numbers are not needed to analyse a roadwork plan, so they are masked before the text leaves this machine.
  const normalizedText = maskPdpa(toArabicDigits(documentText));
  const corridors = (deps.corridors ?? defaultCorridors)();
  const stage1Request = buildStage1Request({ documentText: normalizedText, hasMedia: sendFile, corridors });
  const stage1Call = await ai(
    {
      ...stage1Request,
      media: sendFile && input.file ? [input.file] : [],
      schema: stage1OutputSchema,
      thinking: thinkingForStage(1, env),
    },
    { env },
  );
  if (!stage1Call.ok) {
    record("extractAndNormalizePlan", "failed", started, [...notes, `AI: ${stage1Call.errorMessageTh}`].join(" | "));
    return fail(trace, ctx, ERROR_CODE[stage1Call.kind], stage1Call.errorMessageTh);
  }
  notes.push(`AI ${stage1Call.model} ใช้เวลา ${stage1Call.durationMs} ms`);

  const out = stage1Call.data;
  const stage1: Stage1Result = {
    ...out,
    district: out.district ? out.district.replace(/^เขต\s*/, "").trim() || null : null,
    projectPeriod: { startMonth: monthOrNull(out.projectPeriod.startMonth), endMonth: monthOrNull(out.projectPeriod.endMonth) },
    rawNormalizedText: normalizedText,
  };

  if (!stage1.isRelevant) {
    record("extractAndNormalizePlan", "completed", started, `${notes.join(" | ")} | AI ตัดสินว่าไม่ใช่เอกสารแผนงานก่อสร้าง`);
    return done(buildNotRelevantResult(NOT_ROADWORK_MESSAGE_TH, stage1));
  }
  record("extractAndNormalizePlan", "completed", started, notes.join(" | "));

  // ------------------------------------------------------------------ Stage 2
  started = now();
  const stage2: Stage2Result = retrieve({ canonicalRoadId: stage1.roadLocation.canonicalRoadId, district: stage1.district });
  const stage2Notes = [
    `จุดสังเกต ${stage2.landmarksChainKm.length} จุด`,
    `โครงการเดิมบนถนน ${stage2.existingProjects.length} รายการ`,
    `ค้ำประกัน ${stage2.warrantyRecordsMatched.length} รายการ (ทะเบียนค้ำประกัน ${stage2.warrantyRegistryRows.length} แถว)`,
    `ทะเบียนถนน/ซอย ${stage2.registeredRoadsTotal} รายการ`,
  ];
  if (stage2.missingReferenceFiles.length > 0) stage2Notes.push(`ไม่พบหรืออ่านไม่ได้: ${stage2.missingReferenceFiles.join(", ")}`);
  stage2Notes.push(...stage2.warnings);
  record("retrieveCorridorAndProjects", "completed", started, stage2Notes.join(" | "));

  // ------------------------------------------------------------------ Stage 3
  started = now();
  const unresolved = (reason: string): Stage3Result => {
    record("analyzeConflictAndSynthesizeOrder", "completed", started, reason);
    return { conflictScore: 0, conflictLevel: "NEEDS_CLARIFICATION", conflicts: [], savingsEstimateTHB: 0, planKmStart: null, planKmEnd: null };
  };

  let stage3: Stage3Result;
  if (stage2.landmarksChainKm.length < 2) {
    stage3 = unresolved("ไม่พบถนนสายนี้หรือจุดสังเกตในข้อมูลอ้างอิง จึงไม่เรียก AI และขอข้อมูลเพิ่ม");
  } else {
    const roadName = corridors.find((c) => c.canonicalRoadId === stage1.roadLocation.canonicalRoadId)?.roadNameStandard ?? stage1.roadLocation.canonicalRoadId ?? "";
    const stage3Request = buildStage3Request({ stage1, stage2, roadName, documentExcerpt: normalizedText.slice(0, DOCUMENT_EXCERPT_CHARS) });
    const stage3Call = await ai(
      {
        ...stage3Request,
        media: sendFile && input.file ? [input.file] : [],
        schema: stage3OutputSchema,
        thinking: thinkingForStage(3, env),
      },
      { env },
    );
    if (!stage3Call.ok) {
      record("analyzeConflictAndSynthesizeOrder", "failed", started, `AI: ${stage3Call.errorMessageTh}`);
      return fail(trace, ctx, ERROR_CODE[stage3Call.kind], stage3Call.errorMessageTh);
    }

    const placed = stage3Call.data;
    const chain = stage2.landmarksChainKm;
    const minKm = chain[0].km;
    const maxKm = chain[chain.length - 1].km;
    const startKm = placed.planKmStart;
    const endKm = placed.planKmEnd;
    const inChain =
      startKm !== null && endKm !== null && Math.min(startKm, endKm) >= minKm - 0.001 && Math.max(startKm, endKm) <= maxKm + 0.001;

    if (!inChain) {
      stage3 = unresolved(`AI ระบุช่วง กม. ของแผนงานบนแนวถนนไม่ได้ จึงขอข้อมูลเพิ่ม (${placed.planKmBasis})`);
    } else {
      const analysis = analyzeConflicts(
        {
          kmStart: startKm,
          kmEnd: endKm,
          roadSide: stage1.roadLocation.roadSide,
          period: stage1.projectPeriod,
          excavationDepthMeters: stage1.excavationDepthMeters ?? null,
          surfaceType: stage1.surfaceType,
          roadOwnerIfNotBma: placed.roadOwnerIfNotBma,
          overlapsPttGasPipeline: placed.overlapsPttGasPipeline,
          overlapsMrtaStructure: placed.overlapsMrtaStructure,
        },
        stage2.existingProjects,
        stage2.referenceCosts,
      );
      const kmStart = Math.min(startKm, endKm);
      const kmEnd = Math.max(startKm, endKm);
      const agencies = [...new Set([stage1.agency, ...analysis.involvedAgencies].filter((a) => a.trim() !== ""))];
      stage3 = {
        conflictScore: analysis.score,
        conflictLevel: analysis.level,
        conflicts: analysis.conflicts,
        savingsEstimateTHB: analysis.savingsEstimateTHB,
        savingsInputs: analysis.savingsInputs,
        planKmStart: kmStart,
        planKmEnd: kmEnd,
        jurisdictionAlert: analysis.jurisdictionAlert,
        pttMarkingRequired: analysis.pttMarkingRequired,
        jointTrenchingOrderText:
          analysis.level === "NORMAL"
            ? undefined
            : fillOrderLetter(placed.orderLetterTh, {
                kmStart,
                kmEnd,
                overlapMeters: analysis.directOverlapMeters,
                savingsTHB: analysis.savingsEstimateTHB,
                agencies,
              }),
      };
      record(
        "analyzeConflictAndSynthesizeOrder",
        "completed",
        started,
        `AI ${stage3Call.model} ใช้เวลา ${stage3Call.durationMs} ms | แผนงานอยู่ กม. ${kmStart}-${kmEnd} (${placed.planKmBasis}) | พบรายการทับซ้อน ${analysis.conflicts.length} รายการ ทับซ้อนฝั่งเดียวกัน ${analysis.directOverlapMeters} เมตร`,
      );
    }
  }

  // ------------------------------------------------------------------ Stage 4
  started = now();
  const guarded = applyGuardrails(stage1, stage3);
  let result = guarded.result;
  const stage4Notes = guarded.corrections.length > 0 ? guarded.corrections : ["ไม่มีค่าที่ต้องแก้ไข"];
  for (const step of deps.postProcessors ?? []) {
    try {
      result = await step(result);
    } catch {
      stage4Notes.push("ขั้นตอนเสริมหลังประมวลผลล้มเหลวและถูกข้าม");
    }
  }
  record("applyPostProcessGuardrails", "completed", started, stage4Notes.join(" | "));
  return done(result);
}
