import { connection } from "next/server";
import { getCase } from "@/lib/db/caseStore";
import type { ApiErrorResponse } from "@/types/contract";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  await connection();
  try {
    const { id } = await ctx.params;
    const found = getCase(id);
    if (!found) {
      const body: ApiErrorResponse = { errorCode: "CASE_NOT_FOUND", message: "ไม่พบเคสที่ต้องการ อาจถูกลบหรือรหัสเคสไม่ถูกต้อง" };
      return Response.json(body, { status: 404 });
    }
    return Response.json(found, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("[api/cases/id] unexpected error", cause instanceof Error ? cause.name : typeof cause);
    const body: ApiErrorResponse = { errorCode: "INTERNAL_ERROR", message: "ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง" };
    return Response.json(body, { status: 500 });
  }
}
