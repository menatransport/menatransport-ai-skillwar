/**
 * Client for the local OpenThai OCR service (services/openthai-ocr).
 * The service is optional. Nothing in this file throws: every failure is returned as a status.
 */

export const DEFAULT_OCR_SERVICE_URL = "http://127.0.0.1:8080";
export const OCR_TIMEOUT_MS = 8000;
export const OCR_HEALTH_TIMEOUT_MS = 1500;
export const OCR_MAX_PAGES = 3;

export type OcrResult =
  | {
      status: "ok";
      /** Page-marked text: "[หน้า N]" before each page, Arabic numerals, blank pages dropped. */
      text: string;
      confidencePct: number;
      durationMs: number;
      engine: string;
      pagesRead: number;
      totalPages: number;
    }
  | { status: "no_text"; durationMs: number }
  | { status: "unavailable"; reason: "connection" | "timeout" | "http_error" | "bad_response" };

export interface OcrClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function resolveBaseUrl(options?: OcrClientOptions): string {
  return (options?.baseUrl ?? process.env.OCR_SERVICE_URL ?? DEFAULT_OCR_SERVICE_URL).replace(/\/+$/, "");
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

export async function tryLocalOpenThaiOcr(
  file: { mimeType: string; base64: string },
  options?: OcrClientOptions,
): Promise<OcrResult> {
  const doFetch = options?.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(`${resolveBaseUrl(options)}/ocr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileBase64: file.base64, mimeType: file.mimeType, maxPages: OCR_MAX_PAGES }),
      signal: AbortSignal.timeout(options?.timeoutMs ?? OCR_TIMEOUT_MS),
    });
  } catch (error) {
    return { status: "unavailable", reason: isTimeout(error) ? "timeout" : "connection" };
  }
  if (!response.ok) return { status: "unavailable", reason: "http_error" };

  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    return { status: "unavailable", reason: isTimeout(error) ? "timeout" : "bad_response" };
  }

  const body = data as {
    pages?: { page?: unknown; textNormalizedDigits?: unknown }[];
    avgConfidencePct?: unknown;
    totalDurationMs?: unknown;
    engine?: unknown;
    pagesProcessed?: unknown;
    totalPagesInDocument?: unknown;
  } | null;
  if (!body || !Array.isArray(body.pages)) return { status: "unavailable", reason: "bad_response" };

  const durationMs = typeof body.totalDurationMs === "number" ? body.totalDurationMs : 0;
  const blocks: string[] = [];
  for (const page of body.pages) {
    const text = typeof page?.textNormalizedDigits === "string" ? page.textNormalizedDigits.trim() : "";
    if (text !== "") blocks.push(`[หน้า ${typeof page.page === "number" ? page.page : blocks.length + 1}]\n${text}`);
  }
  if (blocks.length === 0) return { status: "no_text", durationMs };

  const pagesRead = typeof body.pagesProcessed === "number" ? body.pagesProcessed : body.pages.length;
  return {
    status: "ok",
    text: blocks.join("\n\n"),
    confidencePct: typeof body.avgConfidencePct === "number" ? body.avgConfidencePct : 0,
    durationMs,
    engine: typeof body.engine === "string" ? body.engine : "OpenThai OCR",
    pagesRead,
    totalPages: typeof body.totalPagesInDocument === "number" ? body.totalPagesInDocument : pagesRead,
  };
}

/** Quick check used by GET /api/health and the preflight script. */
export async function checkOcrHealth(options?: OcrClientOptions): Promise<{ status: "ready" | "unavailable"; latencyMs?: number }> {
  const doFetch = options?.fetchImpl ?? fetch;
  const started = Date.now();
  try {
    const response = await doFetch(`${resolveBaseUrl(options)}/health`, {
      signal: AbortSignal.timeout(options?.timeoutMs ?? OCR_HEALTH_TIMEOUT_MS),
    });
    return response.ok ? { status: "ready", latencyMs: Date.now() - started } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}
