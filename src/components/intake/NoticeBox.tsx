"use client";

import { Info, RotateCcw, TriangleAlert } from "lucide-react";

export interface NoticeBoxProps {
  kind: "error" | "notRelevant";
  message: string;
  /** Error only: re-sends the same document. Hidden when null. */
  onRetry?: (() => void) | null;
  retryDisabled?: boolean;
}

/** Polite Thai notices on the Intake view. Never shows a stack trace: message comes from ApiErrorResponse. */
export function NoticeBox({ kind, message, onRetry, retryDisabled = false }: NoticeBoxProps) {
  if (kind === "notRelevant") {
    return (
      <div role="status" className="flex gap-3 rounded-[14px] border border-line bg-panel p-4 text-ink">
        <Info size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-2" />
        <div className="min-w-0 space-y-1">
          <h2 className="font-semibold">เอกสารนี้ไม่ใช่แผนงานก่อสร้างหรือสาธารณูปโภค</h2>
          <p className="wrap-anywhere text-ink-2">{message}</p>
          <p className="text-sm text-ink-3">ระบบหยุดที่ด่าน 1 และไม่ได้วิเคราะห์ต่อ ลองแนบใบคำขอขุดหรือประกาศโครงการแทน</p>
        </div>
      </div>
    );
  }

  return (
    <div role="alert" className="flex gap-3 rounded-[14px] border border-clarify bg-clarify-bg p-4 text-clarify-fg">
      <TriangleAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="font-semibold">วิเคราะห์ไม่สำเร็จ</h2>
        <p className="wrap-anywhere">{message}</p>
        <p className="text-sm">ด่านที่ทำได้แสดงอยู่ในสถานะ AI 4 ด่านด้านบน</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            disabled={retryDisabled}
            className="mt-2 inline-flex h-10 items-center gap-2 rounded-[10px] border border-clarify bg-card px-4 text-sm font-semibold text-clarify-fg transition-colors duration-200 enabled:hover:bg-clarify-bg disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw size={16} aria-hidden="true" />
            ลองส่งเอกสารเดิมอีกครั้ง
          </button>
        ) : null}
      </div>
    </div>
  );
}
