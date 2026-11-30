"use client";

import { useEffect, useId, useState } from "react";
import { Check, Circle, CircleMinus, Loader2, Timer, X, type LucideIcon } from "lucide-react";
import { STAGE_ORDER } from "@/types/contract";
import type { PipelineTraceRecord, StageName, StageStatus } from "@/types/contract";
import { STAGE_LABEL_TH, STAGE_STATUS_TH, formatDurationMs } from "@/components/uiLabels";

export interface StageTrackerProps {
  /** Final trace returned by the API; null when there is no result yet. */
  trace: PipelineTraceRecord[] | null;
  /** True while the analysis request is in flight. */
  running: boolean;
  /** Denser variant: hides stage details. */
  compact?: boolean;
}

/** Which stages call the AI and which are plain code (tech.md section 3). */
const STAGE_KIND: Record<StageName, "AI" | "โค้ด"> = {
  extractAndNormalizePlan: "AI",
  retrieveCorridorAndProjects: "โค้ด",
  analyzeConflictAndSynthesizeOrder: "AI",
  applyPostProcessGuardrails: "โค้ด",
};

const STATUS_STYLE: Record<
  StageStatus,
  { Icon: LucideIcon; node: string; label: string; iconClass?: string }
> = {
  waiting: { Icon: Circle, node: "border-line-strong bg-card text-ink-3", label: "text-ink-3" },
  running: {
    Icon: Loader2,
    node: "stage-pulse border-ink bg-card text-ink",
    label: "text-ink",
    iconClass: "animate-spin",
  },
  completed: { Icon: Check, node: "border-ink bg-ink text-white", label: "text-normal-fg" },
  failed: { Icon: X, node: "border-critical bg-critical-bg text-critical-fg", label: "text-critical-fg" },
  skipped: { Icon: CircleMinus, node: "border-line bg-panel text-ink-3", label: "text-ink-3" },
};

/** Statuses whose recorded duration is final and worth showing. */
const TIMED_STATUSES: ReadonlySet<StageStatus> = new Set<StageStatus>(["completed", "failed", "skipped"]);

interface StageRow {
  stage: StageName;
  status: StageStatus;
  record: PipelineTraceRecord | undefined;
}

function isStageStatus(value: unknown): value is StageStatus {
  return typeof value === "string" && Object.hasOwn(STATUS_STYLE, value);
}

/**
 * Real statuses come only from the server trace. Without a trace, a running
 * request shows stage 1 as running and the rest as waiting, because real
 * per-stage progress is unknown until the server answers.
 */
function resolveRows(trace: PipelineTraceRecord[] | null, running: boolean): StageRow[] {
  if (trace) {
    const byStage = new Map<StageName, PipelineTraceRecord>();
    for (const record of trace) byStage.set(record.stage, record);
    return STAGE_ORDER.map((stage) => {
      const record = byStage.get(stage);
      return { stage, status: isStageStatus(record?.status) ? record.status : "waiting", record };
    });
  }
  return STAGE_ORDER.map((stage, index) => ({
    stage,
    status: running && index === 0 ? "running" : "waiting",
    record: undefined,
  }));
}

function sumDurations(trace: PipelineTraceRecord[]): number {
  return trace.reduce(
    (sum, record) =>
      sum + (Number.isFinite(record.durationMs) && record.durationMs > 0 ? record.durationMs : 0),
    0,
  );
}

/** Wall-clock time of the request in flight. Mounted per run, so every run starts at 0.0. */
function ElapsedClock() {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const startedAt = performance.now();
    const id = window.setInterval(() => {
      setElapsedMs(performance.now() - startedAt);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span role="timer" className="inline-flex items-center gap-1.5">
      <Timer size={15} aria-hidden="true" className="shrink-0 text-ink-3" />
      เวลาที่ใช้ <span className="font-mono tabular-nums text-ink">{(elapsedMs / 1000).toFixed(1)}</span> วินาที
    </span>
  );
}

export function StageTracker({ trace, running, compact = false }: StageTrackerProps) {
  const headingId = useId();

  const records = trace ?? [];
  const hasTrace = records.length > 0;
  const rows = resolveRows(hasTrace ? records : null, running);
  const showClock = running && !hasTrace;

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="text-lg font-semibold text-ink">
          AI ตรวจ 4 ด่าน
        </h2>
        <p className="text-sm text-ink-3">
          {showClock ? (
            <ElapsedClock />
          ) : hasTrace ? (
            <>
              รวม <span className="font-mono tabular-nums text-ink">{formatDurationMs(sumDurations(records))}</span>
            </>
          ) : (
            "AI 2 ด่าน · โค้ดตรวจสอบ 2 ด่าน"
          )}
        </p>
      </div>

      <ol role="list" aria-live="polite" className="mt-4">
        {rows.map(({ stage, status, record }, index) => {
          const style = STATUS_STYLE[status];
          const StatusIcon = style.Icon;
          const label = STAGE_LABEL_TH[stage];
          const isLast = index === rows.length - 1;
          const message = typeof record?.message === "string" ? record.message.trim() : "";
          const durationText =
            record && TIMED_STATUSES.has(status) ? formatDurationMs(record.durationMs) : null;

          return (
            <li key={stage} className="relative flex gap-3.5">
              {/* connector to the next stage: solid once this stage is done */}
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className={`absolute left-[0.9375rem] top-9 bottom-0 w-0.5 -translate-x-1/2 rounded-full transition-colors duration-200 ${
                    status === "completed" ? "bg-ink" : "bg-line"
                  }`}
                />
              ) : null}

              <span
                className={`relative z-[1] grid size-[1.875rem] shrink-0 place-items-center rounded-full border-2 transition-colors duration-200 ${style.node}`}
              >
                {status === "waiting" ? (
                  <span className="font-mono text-sm font-semibold tabular-nums">{index + 1}</span>
                ) : (
                  <StatusIcon size={15} strokeWidth={2.5} aria-hidden="true" className={style.iconClass} />
                )}
              </span>

              <div className={`min-w-0 flex-1 ${isLast ? "pb-0" : compact ? "pb-4" : "pb-5"}`}>
                {/* The AI/code tag flows inline after the title so it never sits on a line of its own */}
                <p className="pt-0.5 font-semibold text-ink">
                  <span className="sr-only">ด่านที่ {index + 1} </span>
                  {label.title}{" "}
                  <span className="ml-1 inline-block rounded-[6px] border border-line px-1.5 align-[0.1em] text-[0.7rem] font-semibold leading-5 text-ink-3">
                    {STAGE_KIND[stage]}
                  </span>
                </p>
                {!compact ? <p className="mt-0.5 text-sm text-ink-3">{label.detail}</p> : null}
                {message ? (
                  <p className={`mt-1 text-sm break-words ${status === "failed" ? "text-critical-fg" : "text-ink-2"}`}>
                    {message}
                  </p>
                ) : null}
              </div>

              <div className="flex shrink-0 flex-col items-end pt-0.5 text-sm">
                <span className={`font-semibold whitespace-nowrap ${style.label}`}>{STAGE_STATUS_TH[status]}</span>
                {durationText ? (
                  <span className="font-mono tabular-nums text-ink-3">{durationText}</span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      {showClock ? (
        <p className="mt-4 rounded-[10px] bg-panel px-3 py-2 text-sm text-ink-3">
          สถานะจริงของแต่ละด่านจะแสดงเมื่อระบบตอบกลับ
        </p>
      ) : null}
    </section>
  );
}
