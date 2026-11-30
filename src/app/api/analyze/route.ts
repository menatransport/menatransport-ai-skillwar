import { runPipeline } from "@/lib/ai/orchestrator";
import { saveCase } from "@/lib/db/caseStore";
import {
  MAX_UPLOAD_BYTES,
  SUPPORTED_MIME_TYPES,
  type AnalyzeApiResponse,
  type ApiErrorResponse,
  type SupportedMimeType,
} from "@/types/contract";

/** Largest JSON body accepted: a 10 MB file as base64 (about 13.4 MB) plus room for text. */
const MAX_BODY_BYTES = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 200_000;
const MAX_TEXT_CHARS = 100_000;

const ACCEPTED_TYPES_TH = "PDF, PNG, JPEG หรือ WebP";

function error(status: number, errorCode: string, message: string, extra?: Pick<ApiErrorResponse, "pipelineTrace">): Response {
  const body: ApiErrorResponse = { errorCode, message, ...extra };
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const STATUS_FOR_CODE: Record<string, number> = {
  AI_NOT_CONFIGURED: 503,
  AI_TIMEOUT: 504,
  AI_UNAVAILABLE: 502,
  AI_BAD_OUTPUT: 502,
};

export async function POST(request: Request): Promise<Response> {
  try {
    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return error(413, "FILE_TOO_LARGE", `ไฟล์ใหญ่เกินกำหนด กรุณาส่งไฟล์ขนาดไม่เกิน ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return error(400, "BAD_REQUEST", "รูปแบบคำขอไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง");
    }
    const { text, file } = (body ?? {}) as { text?: unknown; file?: { mimeType?: unknown; base64?: unknown } };

    const cleanText = typeof text === "string" ? text.trim() : "";
    if (cleanText.length > MAX_TEXT_CHARS) {
      return error(413, "TEXT_TOO_LONG", `ข้อความยาวเกินกำหนด กรุณาส่งไม่เกิน ${MAX_TEXT_CHARS.toLocaleString("en-US")} ตัวอักษร`);
    }

    let upload: { mimeType: SupportedMimeType; base64: string } | undefined;
    if (file !== undefined && file !== null) {
      const mimeType = typeof file.mimeType === "string" ? file.mimeType : "";
      if (!(SUPPORTED_MIME_TYPES as readonly string[]).includes(mimeType)) {
        return error(415, "UNSUPPORTED_FILE_TYPE", `ชนิดไฟล์ไม่รองรับ กรุณาส่งไฟล์ ${ACCEPTED_TYPES_TH}`);
      }
      const rawBase64 = typeof file.base64 === "string" ? file.base64 : "";
      const base64 = rawBase64.startsWith("data:") ? rawBase64.slice(rawBase64.indexOf(",") + 1) : rawBase64;
      if (base64 === "") return error(400, "EMPTY_FILE", "ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่");
      if (Buffer.byteLength(base64, "base64") > MAX_UPLOAD_BYTES) {
        return error(413, "FILE_TOO_LARGE", `ไฟล์ใหญ่เกินกำหนด กรุณาส่งไฟล์ขนาดไม่เกิน ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
      }
      upload = { mimeType: mimeType as SupportedMimeType, base64 };
    }

    if (!cleanText && !upload) {
      return error(400, "EMPTY_INPUT", "กรุณาวางข้อความหรืออัปโหลดไฟล์เอกสารก่อนตรวจสอบ");
    }

    const outcome = await runPipeline({ text: cleanText || undefined, file: upload });
    if (!outcome.ok) {
      return error(STATUS_FOR_CODE[outcome.errorCode] ?? 500, outcome.errorCode, outcome.message, { pipelineTrace: outcome.pipelineTrace });
    }

    const saved = saveCase(outcome.planText, outcome.result, outcome.pipelineTrace);
    const response: AnalyzeApiResponse = { caseId: saved.caseId, result: outcome.result, pipelineTrace: outcome.pipelineTrace };
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("[api/analyze] unexpected error", cause instanceof Error ? cause.name : typeof cause);
    return error(500, "INTERNAL_ERROR", "ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง");
  }
}
