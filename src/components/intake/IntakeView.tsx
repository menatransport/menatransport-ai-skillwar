"use client";

import type { ReactNode } from "react";
import type { AnalyzeRequestBody, PipelineTraceRecord } from "@/types/contract";
import { IntakeForm, type IntakePreview } from "@/components/IntakeForm";
import { StageTracker } from "@/components/StageTracker";
import { NoticeBox } from "./NoticeBox";

export interface IntakeViewProps {
  running: boolean;
  trace: PipelineTraceRecord[] | null;
  errorMessage: string | null;
  notRelevantMessage: string | null;
  onSubmit: (request: AnalyzeRequestBody, preview: IntakePreview) => void;
  /** Re-sends the last document after an error; null when there is nothing to resend. */
  onRetry: (() => void) | null;
  /** Latest result summary (ResultCard), already wrapped in an error boundary by the page. */
  result: ReactNode;
}

const CARD = "min-w-0 rounded-[18px] border border-line bg-card p-5 desk:p-6";

/**
 * View 1. Desktop: form card on the left, pipeline + outcome on the right.
 * Mobile: the same blocks stacked in reading order.
 */
export function IntakeView({ running, trace, errorMessage, notRelevantMessage, onSubmit, onRetry, result }: IntakeViewProps) {
  return (
    <div className="mx-auto grid w-full max-w-[90rem] items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <h1 className="sr-only">ยื่นตรวจแผนขุดและเอกสารโครงการใหม่</h1>

      <section className={CARD}>
        <IntakeForm disabled={running} onSubmit={onSubmit} />
      </section>

      <div className="flex min-w-0 flex-col gap-4">
        <section className={CARD}>
          <StageTracker trace={trace} running={running} />
        </section>

        {errorMessage ? (
          <NoticeBox kind="error" message={errorMessage} onRetry={onRetry} retryDisabled={running} />
        ) : null}
        {notRelevantMessage ? <NoticeBox kind="notRelevant" message={notRelevantMessage} /> : null}

        {result}
      </div>
    </div>
  );
}
