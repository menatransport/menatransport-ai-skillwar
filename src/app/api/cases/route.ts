import { connection } from "next/server";
import { listCases } from "@/lib/db/caseStore";
import type { ApiErrorResponse } from "@/types/contract";

export async function GET(): Promise<Response> {
  // The case file changes while the app runs, so this must never be prerendered.
  await connection();
  try {
    return Response.json(listCases(), { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("[api/cases] unexpected error", cause instanceof Error ? cause.name : typeof cause);
    const body: ApiErrorResponse = { errorCode: "INTERNAL_ERROR", message: "ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง" };
    return Response.json(body, { status: 500 });
  }
}
