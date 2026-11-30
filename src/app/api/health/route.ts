import { existsSync } from "node:fs";
import path from "node:path";
import { connection } from "next/server";
import { getAiConfigStatus } from "@/lib/ai/client";
import { checkOcrHealth } from "@/lib/ai/ocr";
import { DEFAULT_REFERENCE_DIR, REFERENCE_FILES } from "@/lib/reference/loader";
import type { HealthResponse } from "@/types/contract";

/** Readiness check for the presenter. Reports names only, never credential values. */
export async function GET(): Promise<Response> {
  await connection();
  try {
    const body: HealthResponse = {
      ocr: await checkOcrHealth(),
      ai: getAiConfigStatus(),
      referenceFiles: {
        missing: Object.values(REFERENCE_FILES).filter((name) => !existsSync(path.join(DEFAULT_REFERENCE_DIR, name))),
      },
    };
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("[api/health] unexpected error", cause instanceof Error ? cause.name : typeof cause);
    const body: HealthResponse = {
      ocr: { status: "unavailable" },
      ai: { provider: "unknown", configured: false, missingEnvVars: [] },
      referenceFiles: { missing: [] },
    };
    return Response.json(body, { status: 500 });
  }
}
