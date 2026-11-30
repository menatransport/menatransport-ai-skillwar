"use client";

import { Component, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";

type Props = { children: ReactNode; onBack?: () => void; backLabel?: string };
type State = { failed: boolean };

/** Crash guard: a malformed result shows a polite Thai notice instead of a blank page. Key it by case id. */
export class RenderBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="flex w-full flex-col items-start gap-3 rounded-[14px] border border-clarify bg-clarify-bg p-5 text-clarify-fg"
      >
        <div className="flex items-center gap-2">
          <TriangleAlert size={20} aria-hidden="true" className="shrink-0" />
          <h2 className="text-lg font-semibold">แสดงผลวิเคราะห์ไม่สำเร็จ</h2>
        </div>
        <p>ข้อมูลผลวิเคราะห์ที่ได้รับมีรูปแบบไม่ครบถ้วน กรุณายื่นตรวจอีกครั้ง หรือแจ้งผู้ดูแลระบบ</p>
        {this.props.onBack ? (
          <button
            type="button"
            onClick={this.props.onBack}
            className="inline-flex h-10 items-center rounded-[10px] border border-clarify bg-card px-4 text-sm font-semibold transition-colors duration-200 hover:bg-clarify-bg"
          >
            {this.props.backLabel ?? "ปิด"}
          </button>
        ) : null}
      </div>
    );
  }
}
