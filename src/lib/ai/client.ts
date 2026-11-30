import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { z } from "zod";
import type { SupportedMimeType } from "@/types/contract";
import { toProviderJsonSchema } from "./schemas";

/**
 * AI provider adapter. The orchestrator only calls `callAi`.
 * Provider, models and credentials come from environment variables only.
 *
 * This build ships the Gemini provider. Other providers plug in through `PROVIDERS`
 * without any change to the orchestrator.
 */

export const DEFAULT_PROVIDER = "gemini";
export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_AI_TIMEOUT_MS = 15000;
export const MAX_OUTPUT_TOKENS = 16384;

export type AiThinking = "low" | "medium";

export interface AiMedia {
  mimeType: SupportedMimeType;
  base64: string;
}

export interface AiCallInput<T> {
  system: string;
  prompt: string;
  media?: AiMedia[];
  schema: z.ZodType<T>;
  thinking?: AiThinking;
}

export type AiFailureKind = "config" | "timeout" | "provider" | "invalid_output";

export type AiCallResult<T> =
  | { ok: true; data: T; model: string; attempts: number; durationMs: number }
  | {
      ok: false;
      kind: AiFailureKind;
      /** Polite Thai message that is safe to show to the user. */
      errorMessageTh: string;
      /** Short technical note with secrets removed. For logs and the command line tools. */
      detail: string;
      attempts: number;
    };

/** What a provider receives for one attempt. It returns the model's raw JSON text. */
export interface ProviderRequest {
  model: string;
  system: string;
  prompt: string;
  media: AiMedia[];
  jsonSchema: object;
  thinking: AiThinking;
  signal: AbortSignal;
  env: NodeJS.ProcessEnv;
}
export type ProviderFn = (request: ProviderRequest) => Promise<string>;

export class AiConfigError extends Error {
  constructor(readonly messageTh: string) {
    super(messageTh);
    this.name = "AiConfigError";
  }
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface AiConfig {
  provider: string;
  model: string;
  fallbackModel: string;
  timeoutMs: number;
}

export function resolveAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const provider = (env.AI_PROVIDER?.trim() || DEFAULT_PROVIDER).toLowerCase();
  const gemini = provider === "gemini";
  const timeout = Number(env.AI_TIMEOUT_MS);
  return {
    provider,
    model: env.AI_MODEL?.trim() || (gemini ? DEFAULT_GEMINI_MODEL : ""),
    fallbackModel: env.AI_FALLBACK_MODEL?.trim() || (gemini ? DEFAULT_GEMINI_FALLBACK_MODEL : ""),
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_AI_TIMEOUT_MS,
  };
}

/** Environment variables a provider needs. Names only. */
const REQUIRED_ENV: Record<string, string[]> = {
  gemini: ["GEMINI_API_KEY"],
};

/** Used by GET /api/health and the preflight script. Never returns values. */
export function getAiConfigStatus(env: NodeJS.ProcessEnv = process.env): {
  provider: string;
  configured: boolean;
  missingEnvVars: string[];
} {
  const { provider } = resolveAiConfig(env);
  const required = REQUIRED_ENV[provider];
  if (!required) return { provider, configured: false, missingEnvVars: [] };
  const missingEnvVars = required.filter((name) => !env[name]?.trim());
  return { provider, configured: missingEnvVars.length === 0, missingEnvVars };
}

/** Thinking level per stage. Gemini 4 requires one. Override with AI_THINKING_STAGE1 / AI_THINKING_STAGE3. */
export function thinkingForStage(stage: 1 | 3, env: NodeJS.ProcessEnv = process.env): AiThinking {
  const raw = env[`AI_THINKING_STAGE${stage}`]?.trim().toLowerCase();
  if (raw === "low" || raw === "medium") return raw;
  return stage === 1 ? "low" : "medium";
}

// ---------------------------------------------------------------------------
// Gemini provider
// ---------------------------------------------------------------------------

const THINKING_LEVELS: Record<AiThinking, ThinkingLevel> = {
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
};

const geminiProvider: ProviderFn = async (request) => {
  const apiKey = request.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new AiConfigError("ยังไม่ได้ตั้งค่า GEMINI_API_KEY ในไฟล์ .env.local");

  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
  const response = await ai.models.generateContent({
    model: request.model,
    contents: [
      {
        role: "user",
        parts: [
          { text: request.prompt },
          ...request.media.map((m) => ({ inlineData: { mimeType: m.mimeType, data: m.base64 } })),
        ],
      },
    ],
    config: {
      systemInstruction: request.system,
      responseMimeType: "application/json",
      responseJsonSchema: request.jsonSchema,
      thinkingConfig: { thinkingLevel: THINKING_LEVELS[request.thinking] },
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      abortSignal: request.signal,
    },
  });
  return response.text ?? "";
};

export const PROVIDERS: Record<string, ProviderFn> = {
  gemini: geminiProvider,
};

// ---------------------------------------------------------------------------
// Calling with timeout, one fallback retry, and output validation
// ---------------------------------------------------------------------------

class TimeoutError extends Error {
  constructor() {
    super("timeout");
    this.name = "TimeoutError";
  }
}

class InvalidOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidOutputError";
  }
}

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TimeoutError());
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Removes anything that looks like a key from text that may be logged or printed. */
export function redactSecrets(text: string, env: NodeJS.ProcessEnv = process.env): string {
  let out = text.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]");
  for (const name of ["GEMINI_API_KEY", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "AWS_BEARER_TOKEN_BEDROCK", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"]) {
    const value = env[name]?.trim();
    if (value && value.length >= 8) out = out.split(value).join("[redacted]");
  }
  return out;
}

function describeError(error: unknown, env: NodeJS.ProcessEnv): string {
  const status = (error as { status?: unknown })?.status;
  const name = error instanceof Error ? error.name : typeof error;
  const message = error instanceof Error ? error.message : String(error);
  return redactSecrets(`${name}${typeof status === "number" ? ` ${status}` : ""}: ${message}`.slice(0, 400), env);
}

const MESSAGE_TIMEOUT = (seconds: number) =>
  `AI ตอบช้าเกิน ${seconds} วินาที ระบบลองโมเดลสำรองแล้วแต่ยังไม่สำเร็จ กรุณาลองใหม่อีกครั้ง`;
const MESSAGE_PROVIDER = "เชื่อมต่อบริการ AI ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตและ API key แล้วลองใหม่อีกครั้ง";
const MESSAGE_INVALID = "AI ตอบกลับในรูปแบบที่ระบบไม่รองรับ กรุณาลองใหม่อีกครั้ง";

export interface CallAiOptions {
  env?: NodeJS.ProcessEnv;
  /** Replaces the provider table. Used by tests. */
  providers?: Record<string, ProviderFn>;
}

export async function callAi<T>(input: AiCallInput<T>, options: CallAiOptions = {}): Promise<AiCallResult<T>> {
  const env = options.env ?? process.env;
  const providers = options.providers ?? PROVIDERS;
  const config = resolveAiConfig(env);
  const started = Date.now();

  const provider = providers[config.provider];
  if (!provider) {
    return {
      ok: false,
      kind: "config",
      errorMessageTh: `ยังไม่รองรับผู้ให้บริการ AI "${config.provider}" ในเวอร์ชันนี้ กรุณาตั้ง AI_PROVIDER=gemini ในไฟล์ .env.local`,
      detail: `unsupported provider ${config.provider}`,
      attempts: 0,
    };
  }
  const status = getAiConfigStatus(env);
  // Providers that declare required variables must have them. A provider with none declared is trusted to check for itself.
  if (REQUIRED_ENV[config.provider] && !status.configured) {
    return {
      ok: false,
      kind: "config",
      errorMessageTh: `ยังไม่ได้ตั้งค่า ${status.missingEnvVars.join(", ")} ในไฟล์ .env.local`,
      detail: `missing ${status.missingEnvVars.join(", ")}`,
      attempts: 0,
    };
  }

  const models = [config.model];
  if (config.fallbackModel && config.fallbackModel !== config.model) models.push(config.fallbackModel);
  else models.push(config.model);

  const jsonSchema = toProviderJsonSchema(input.schema);
  let lastKind: AiFailureKind = "provider";
  let lastDetail = "";

  for (let attempt = 0; attempt < models.length; attempt++) {
    const model = models[attempt];
    try {
      const raw = await withTimeout(config.timeoutMs, (signal) =>
        provider({
          model,
          system: input.system,
          prompt: input.prompt,
          media: input.media ?? [],
          jsonSchema,
          thinking: input.thinking ?? "low",
          signal,
          env,
        }),
      );
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new InvalidOutputError("answer is not valid JSON");
      }
      const parsed = input.schema.safeParse(json);
      if (!parsed.success) {
        throw new InvalidOutputError(`answer does not match the schema: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
      }
      return { ok: true, data: parsed.data, model, attempts: attempt + 1, durationMs: Date.now() - started };
    } catch (error) {
      if (error instanceof AiConfigError) {
        return { ok: false, kind: "config", errorMessageTh: error.messageTh, detail: error.message, attempts: attempt + 1 };
      }
      lastKind = error instanceof TimeoutError ? "timeout" : error instanceof InvalidOutputError ? "invalid_output" : "provider";
      lastDetail = `${model}: ${describeError(error, env)}`;
      console.error(`[ai] attempt ${attempt + 1} failed (${lastKind}) ${lastDetail}`);
    }
  }

  return {
    ok: false,
    kind: lastKind,
    errorMessageTh:
      lastKind === "timeout" ? MESSAGE_TIMEOUT(Math.round(config.timeoutMs / 1000)) : lastKind === "invalid_output" ? MESSAGE_INVALID : MESSAGE_PROVIDER,
    detail: lastDetail,
    attempts: models.length,
  };
}
