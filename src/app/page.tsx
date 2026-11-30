"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccessibility } from "@/components/AccessibilityBar";
import { CommandView, type CaseListState } from "@/components/CommandView";
import type { IntakePreview } from "@/components/IntakeForm";
import { buildCommandCases, type CaseEntry } from "@/components/command/caseModel";
import { IntakeView } from "@/components/intake/IntakeView";
import { ResultCard } from "@/components/intake/ResultCard";
import { Navbar, type AppView } from "@/components/shell/Navbar";
import { RenderBoundary } from "@/components/shell/RenderBoundary";
import { SideSwitcher } from "@/components/shell/SideSwitcher";
import { LEVEL_META, STAGE_STATUS_TH, buildResultSpeechTh } from "@/components/uiLabels";
import {
  STAGE_ORDER,
  type AnalysisResult,
  type AnalyzeApiResponse,
  type AnalyzeRequestBody,
  type CaseRecord,
  type CaseSummary,
  type ConflictLevel,
  type PipelineTraceRecord,
} from "@/types/contract";

// ---------------------------------------------------------------------------
// Local view-state types (every data shape comes from @/types/contract)
// ---------------------------------------------------------------------------

type RunStatus = "idle" | "running";
type Submission = { request: AnalyzeRequestBody; preview: IntakePreview };

/** Case details are fetched at most this many at a time. */
const DETAIL_CONCURRENCY = 4;

const INTAKE_SPEECH_TH =
  "หน้ายื่นตรวจแผนขุด. แนบไฟล์ PDF หรือรูปภาพขนาดไม่เกิน 10 เมกะไบต์ หรือวางข้อความรายละเอียดโครงการ แล้วกดปุ่มส่งตรวจ. ระบบจะวิเคราะห์ 4 ด่าน.";
const NOT_RELEVANT_FALLBACK_TH = "ระบบตรวจพบว่าเอกสารนี้ไม่เกี่ยวกับงานก่อสร้างหรือสาธารณูปโภค";
const NETWORK_ERROR_TH =
  "เชื่อมต่อระบบวิเคราะห์ไม่ได้ กรุณาตรวจสอบว่าเซิร์ฟเวอร์ทำงานอยู่ แล้วลองส่งอีกครั้ง";
const INCOMPLETE_RESULT_TH =
  "ระบบวิเคราะห์ส่งผลลัพธ์กลับมาไม่ครบถ้วน กรุณาลองส่งตรวจอีกครั้งหรือแจ้งผู้ดูแลระบบ";

const STAGE_NAMES = new Set<string>(STAGE_ORDER);
const STAGE_STATUSES = new Set<string>(Object.keys(STAGE_STATUS_TH));

// ---------------------------------------------------------------------------
// Type guards for untrusted API JSON
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isConflictLevel(value: unknown): value is ConflictLevel {
  return typeof value === "string" && Object.hasOwn(LEVEL_META, value);
}

/** A relevant result must carry the fields the command view reads; a not-relevant one only feeds the notice. */
function isAnalysisResultLike(value: unknown): value is AnalysisResult {
  if (!isRecord(value) || typeof value.isRelevant !== "boolean") return false;
  if (!value.isRelevant) return true;
  return (
    isRecord(value.roadLocation) &&
    isConflictLevel(value.conflictLevel) &&
    isFiniteNumber(value.conflictScore) &&
    isFiniteNumber(value.savingsEstimateTHB) &&
    Array.isArray(value.conflicts)
  );
}

function isAnalyzeApiResponse(value: unknown): value is AnalyzeApiResponse {
  return (
    isRecord(value) &&
    typeof value.caseId === "string" &&
    isAnalysisResultLike(value.result) &&
    Array.isArray(value.pipelineTrace)
  );
}

/** Keeps only well-formed trace records; null when the value is not an array. */
function readTrace(value: unknown): PipelineTraceRecord[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter(
    (item): item is PipelineTraceRecord =>
      isRecord(item) &&
      typeof item.stage === "string" &&
      STAGE_NAMES.has(item.stage) &&
      typeof item.status === "string" &&
      STAGE_STATUSES.has(item.status) &&
      typeof item.durationMs === "number",
  );
}

/** Polite Thai message from an ApiErrorResponse body, if there is one. */
function readApiMessage(value: unknown): string | null {
  return isRecord(value) && typeof value.message === "string" && value.message.trim()
    ? value.message
    : null;
}

/** Accepts CaseSummary[] or CaseListResponse; drops malformed and duplicate items. */
function readCaseList(value: unknown): { items: CaseSummary[]; warning: string | null } | null {
  const list = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.cases)
      ? value.cases
      : null;
  if (!list) return null;
  const seen = new Set<string>();
  const items: CaseSummary[] = [];
  for (const item of list) {
    if (
      isRecord(item) &&
      typeof item.caseId === "string" &&
      typeof item.createdAt === "string" &&
      isConflictLevel(item.conflictLevel) &&
      !seen.has(item.caseId)
    ) {
      seen.add(item.caseId);
      items.push({
        caseId: item.caseId,
        createdAt: item.createdAt,
        isRelevant: item.isRelevant !== false,
        conflictLevel: item.conflictLevel,
      });
    }
  }
  const warning =
    isRecord(value) && typeof value.warning === "string" && value.warning.trim() ? value.warning : null;
  return { items, warning };
}

/** GET /api/cases/[id] -> CaseRecord, or null when missing or malformed. */
async function fetchCaseRecord(caseId: string, fallbackCreatedAt: string): Promise<CaseRecord | null> {
  try {
    const res = await fetch(`/api/cases/${encodeURIComponent(caseId)}`, { cache: "no-store" });
    const data: unknown = await res.json().catch(() => null);
    if (
      !res.ok ||
      !isRecord(data) ||
      typeof data.caseId !== "string" ||
      typeof data.planText !== "string" ||
      !isAnalysisResultLike(data.result)
    ) {
      return null;
    }
    return {
      caseId: data.caseId,
      createdAt: typeof data.createdAt === "string" ? data.createdAt : fallbackCreatedAt,
      planText: data.planText,
      result: data.result,
      pipelineTrace: readTrace(data.pipelineTrace) ?? [],
    };
  } catch {
    return null;
  }
}

function toPlanText(preview: IntakePreview): string {
  if (preview.text.trim()) return preview.text;
  return preview.fileName ? `ไฟล์แนบ: ${preview.fileName}` : "";
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function Home() {
  // The map (Command view) is the home screen
  const [view, setView] = useState<AppView>("command");

  // Command view data
  const [entries, setEntries] = useState<CaseEntry[]>([]);
  const [listState, setListState] = useState<CaseListState>("loading");
  const [listWarning, setListWarning] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // Intake view
  const [status, setStatus] = useState<RunStatus>("idle");
  const [trace, setTrace] = useState<PipelineTraceRecord[] | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notRelevantMessage, setNotRelevantMessage] = useState<string | null>(null);
  const [latest, setLatest] = useState<AnalyzeApiResponse | null>(null);
  const [lastSubmission, setLastSubmission] = useState<Submission | null>(null);

  const mainRef = useRef<HTMLElement>(null);
  const focusMainAfterSwitch = useRef(false);
  const entriesRef = useRef<CaseEntry[]>([]);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  const updateEntry = useCallback((caseId: string, record: CaseRecord | null) => {
    setEntries((prev) =>
      prev.map((e) =>
        e.caseId === caseId
          ? record
            ? { ...e, status: "ready", record, conflictLevel: record.result.conflictLevel ?? e.conflictLevel }
            : { ...e, status: "error", record: null }
          : e,
      ),
    );
  }, []);

  // Case list, then each case's detail (max DETAIL_CONCURRENCY in flight). State is set only in callbacks.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let parsed: ReturnType<typeof readCaseList> = null;
      try {
        const res = await fetch("/api/cases", { cache: "no-store" });
        const data: unknown = res.ok ? await res.json().catch(() => null) : null;
        parsed = readCaseList(data);
      } catch {
        parsed = null;
      }
      if (cancelled) return;
      if (!parsed) {
        setListState("unavailable");
        return;
      }
      const { items, warning } = parsed;
      setListWarning(warning);

      const readyIds = new Set(entriesRef.current.filter((e) => e.status === "ready").map((e) => e.caseId));
      const toLoad = items.filter((s) => !readyIds.has(s.caseId));
      setEntries((prev) => {
        const known = new Map(prev.map((e) => [e.caseId, e]));
        const fromList = items.map((s): CaseEntry => {
          const existing = known.get(s.caseId);
          return existing?.status === "ready" ? existing : { ...s, status: "loading", record: null };
        });
        // Keep cases added in this session that the list does not have yet
        const listed = new Set(items.map((s) => s.caseId));
        const localOnly = prev.filter((e) => e.status === "ready" && !listed.has(e.caseId));
        return [...localOnly, ...fromList];
      });
      setListState("ready");

      let next = 0;
      const worker = async () => {
        while (!cancelled && next < toLoad.length) {
          const item = toLoad[next++];
          const record = await fetchCaseRecord(item.caseId, item.createdAt);
          if (!cancelled) updateEntry(item.caseId, record);
        }
      };
      await Promise.all(Array.from({ length: Math.min(DETAIL_CONCURRENCY, toLoad.length) }, worker));
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, updateEntry]);

  // Move keyboard and screen-reader focus to the new view after a switch.
  useEffect(() => {
    if (!focusMainAfterSwitch.current) return;
    focusMainAfterSwitch.current = false;
    mainRef.current?.focus({ preventScroll: true });
  }, [view]);

  const running = status === "running";

  function showView(next: AppView) {
    if (next === view) return;
    focusMainAfterSwitch.current = true;
    setView(next);
    window.scrollTo({ top: 0 });
  }

  function reloadList() {
    setListState("loading");
    setReloadKey((key) => key + 1);
  }

  async function retryCase(caseId: string) {
    const entry = entries.find((e) => e.caseId === caseId);
    setEntries((prev) => prev.map((e) => (e.caseId === caseId ? { ...e, status: "loading" } : e)));
    updateEntry(caseId, await fetchCaseRecord(caseId, entry?.createdAt ?? new Date().toISOString()));
  }

  async function handleSubmit(request: AnalyzeRequestBody, preview: IntakePreview) {
    setLastSubmission({ request, preview });
    setStatus("running");
    setTrace(null);
    setErrorMessage(null);
    setNotRelevantMessage(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data: unknown = await res.json().catch(() => null);

      if (res.ok && isAnalyzeApiResponse(data)) {
        const pipelineTrace = readTrace(data.pipelineTrace) ?? [];
        setTrace(pipelineTrace);
        if (data.result.isRelevant === false) {
          const notice = data.result.notRelevantMessage;
          setNotRelevantMessage(typeof notice === "string" && notice.trim() ? notice : NOT_RELEVANT_FALLBACK_TH);
          return;
        }
        const record: CaseRecord = {
          caseId: data.caseId,
          createdAt: new Date().toISOString(),
          planText: toPlanText(preview),
          result: data.result,
          pipelineTrace,
        };
        setEntries((prev) => [
          { caseId: record.caseId, createdAt: record.createdAt, conflictLevel: record.result.conflictLevel, status: "ready", record },
          ...prev.filter((e) => e.caseId !== record.caseId),
        ]);
        setLatest({ ...data, pipelineTrace });
        setSelectedId(record.caseId);
        // Requirement 3.4: a successful analysis opens the Command view (the map) on that case.
        showView("command");
        return;
      }

      // ApiErrorResponse: keep the partial stage trace visible (Requirement 12.3).
      const partialTrace = isRecord(data) ? readTrace(data.pipelineTrace) : null;
      if (partialTrace) setTrace(partialTrace);
      setErrorMessage(
        readApiMessage(data) ??
          (res.ok
            ? INCOMPLETE_RESULT_TH
            : `ระบบวิเคราะห์ยังไม่พร้อมใช้งาน (HTTP ${res.status}) กรุณาลองใหม่อีกครั้งหรือแจ้งผู้ดูแลระบบ`),
      );
    } catch {
      setErrorMessage(NETWORK_ERROR_TH);
    } finally {
      setStatus("idle");
    }
  }

  // Voice read-out: text that is on screen for the current view
  const commandCases = buildCommandCases(entries);
  const selectedCase = commandCases.find((c) => c.caseId === selectedId) ?? null;
  const speechText =
    view === "command"
      ? selectedCase
        ? buildResultSpeechTh(selectedCase.result)
        : commandCases.length === 0
          ? "ศูนย์บัญชาการ แผนที่กรุงเทพมหานคร. ยังไม่มีเคสบนแผนที่."
          : `ศูนย์บัญชาการ แผนที่กรุงเทพมหานคร. มีเคสที่ตรวจแล้ว ${commandCases.length} เคส. ต้องระงับหรือยุบรวม ${
              commandCases.filter((c) => c.result.conflictLevel === "CRITICAL").length
            } เคส.`
      : [
          INTAKE_SPEECH_TH,
          running ? "กำลังวิเคราะห์เอกสาร." : errorMessage ? `วิเคราะห์ไม่สำเร็จ. ${errorMessage}` : notRelevantMessage,
        ]
          .filter(Boolean)
          .join(" ");
  const a11y = useAccessibility(speechText);

  // The latest result card stays out of the way while a new run or its notice is on screen.
  const showLatest = latest !== null && !running && !errorMessage && !notRelevantMessage;

  return (
    <div className="flex min-h-dvh flex-col desk:h-dvh desk:overflow-hidden">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[10px] focus:bg-ink focus:px-4 focus:py-2.5 focus:font-semibold focus:text-white"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>

      <Navbar view={view} onViewChange={showView} a11y={a11y} query={query} onQueryChange={setQuery} />
      <SideSwitcher a11y={a11y} />

      <main id="main" ref={mainRef} tabIndex={-1} className="relative flex-1 focus:outline-none! desk:min-h-0">
        {/* Both views stay mounted so the map keeps its tiles and the form keeps what was typed */}
        <div hidden={view !== "command"} className="desk:absolute desk:inset-0">
          <CommandView
            entries={entries}
            listState={listState}
            listWarning={listWarning}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onRetryCase={(id) => void retryCase(id)}
            onReloadList={reloadList}
            query={query}
            onClearQuery={() => setQuery("")}
            paletteKey={a11y.cvdPalette ? "cvd" : "standard"}
            onNewDocument={() => showView("intake")}
          />
        </div>

        <div
          hidden={view !== "intake"}
          className="p-4 desk:absolute desk:inset-0 desk:overflow-y-auto desk:py-6 desk:pl-6 desk:pr-[5.5rem]"
        >
          <IntakeView
            running={running}
            trace={trace}
            errorMessage={errorMessage}
            notRelevantMessage={notRelevantMessage}
            onSubmit={handleSubmit}
            onRetry={lastSubmission ? () => void handleSubmit(lastSubmission.request, lastSubmission.preview) : null}
            result={
              showLatest && latest ? (
                <RenderBoundary key={latest.caseId}>
                  <ResultCard
                    response={latest}
                    onOpen={() => {
                      setSelectedId(latest.caseId);
                      showView("command");
                    }}
                  />
                </RenderBoundary>
              ) : null
            }
          />
          <p className="mt-6 text-center text-xs text-ink-3">
            ผลวิเคราะห์ทุกเคสประมวลผลจากเอกสารที่ส่งเข้ามาจริง ผ่าน AI 4 ด่าน
          </p>
        </div>
      </main>
    </div>
  );
}
