import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { maskPdpa } from "@/lib/ai/guardrails";
import type { AnalysisResult, CaseListResponse, CaseRecord, PipelineTraceRecord } from "@/types/contract";

/**
 * Local case history in data/runtime-cases.json. Only results the pipeline computed are stored.
 * Plan text is masked with the same PDPA rules as Stage 4 before it is written.
 * Reads never throw: a missing file is created, a damaged file is left untouched.
 */

export const CASES_FILE_NAME = "runtime-cases.json";
export const DEFAULT_CASES_DIR = path.join(process.cwd(), "data");

const CORRUPT_WARNING_TH = "อ่านไฟล์ประวัติเคสไม่ได้ (ข้อมูลเสียหาย) จึงแสดงรายการว่าง ไฟล์เดิมยังไม่ถูกลบหรือแก้ไข";

type ReadOutcome = { ok: true; cases: CaseRecord[] } | { ok: false; reason: "corrupt" | "unreadable" };

function casesPath(dir: string): string {
  return path.join(dir, CASES_FILE_NAME);
}

function readCases(dir: string): ReadOutcome {
  const file = casesPath(dir);
  try {
    if (!existsSync(file)) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, "[]\n", "utf8");
      return { ok: true, cases: [] };
    }
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? { ok: true, cases: parsed as CaseRecord[] } : { ok: false, reason: "corrupt" };
  } catch (error) {
    return { ok: false, reason: error instanceof SyntaxError ? "corrupt" : "unreadable" };
  }
}

/** Writes through a temporary file so a crash cannot leave a half-written history. */
function writeCases(dir: string, cases: CaseRecord[]): void {
  mkdirSync(dir, { recursive: true });
  const file = casesPath(dir);
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(cases, null, 2)}\n`, "utf8");
  renameSync(temp, file);
}

export function saveCase(
  planText: string,
  result: AnalysisResult,
  pipelineTrace: PipelineTraceRecord[],
  dir: string = DEFAULT_CASES_DIR,
): CaseRecord {
  const record: CaseRecord = {
    caseId: randomUUID(),
    createdAt: new Date().toISOString(),
    planText: maskPdpa(planText),
    result,
    pipelineTrace,
  };

  const existing = readCases(dir);
  let cases: CaseRecord[] = [];
  if (existing.ok) {
    cases = existing.cases;
  } else if (existing.reason === "corrupt") {
    // Keep the damaged file as a backup, then start a new history.
    try {
      copyFileSync(casesPath(dir), `${casesPath(dir)}.corrupt-${Date.now()}`);
    } catch {
      // The backup is best effort. Saving must still work.
    }
  }
  try {
    writeCases(dir, [...cases, record]);
  } catch (error) {
    console.error("[caseStore] could not write the case file", error instanceof Error ? error.name : typeof error);
  }
  return record;
}

export function listCases(dir: string = DEFAULT_CASES_DIR): CaseListResponse {
  const outcome = readCases(dir);
  if (!outcome.ok) return { cases: [], warning: CORRUPT_WARNING_TH };
  return {
    cases: outcome.cases
      .map((c) => ({ caseId: c.caseId, createdAt: c.createdAt, isRelevant: c.result.isRelevant, conflictLevel: c.result.conflictLevel }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export function getCase(caseId: string, dir: string = DEFAULT_CASES_DIR): CaseRecord | null {
  const outcome = readCases(dir);
  return outcome.ok ? (outcome.cases.find((c) => c.caseId === caseId) ?? null) : null;
}
