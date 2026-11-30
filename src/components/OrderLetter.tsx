"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, FilePenLine, TriangleExclamationPoint } from "lucide-react";

export interface OrderLetterProps {
  /** Joint Trenching Order text from the API, already PDPA-masked. Rendered exactly as given. */
  text: string;
  /** Show the letter immediately (used inside the order dialog). */
  initiallyOpen?: boolean;
}

type CopyState = "idle" | "copied" | "failed";

const COPY_CONFIRM_MS = 3000;

const COPY_SUCCESS_TH = "คัดลอกหนังสือไปยังคลิปบอร์ดแล้ว";
const COPY_FAILED_TH =
  "คัดลอกอัตโนมัติไม่สำเร็จ กรุณาเลือกข้อความในหนังสือด้านล่าง แล้วกด Ctrl+C (Mac ใช้ Command+C) เพื่อคัดลอกด้วยตนเอง";

const PRIMARY_BUTTON =
  "inline-flex min-h-11 max-w-full items-center gap-2 rounded-[10px] bg-ink px-5 py-2 text-left font-semibold text-white transition-colors duration-150 hover:bg-ink-2 disabled:opacity-50";
const SECONDARY_BUTTON =
  "inline-flex min-h-11 max-w-full items-center gap-2 rounded-[10px] border border-line-strong bg-card px-5 py-2 text-left font-semibold text-ink transition-colors duration-150 hover:bg-hover disabled:opacity-50";

/**
 * Joint Trenching Order letter (Requirement 10). Opens in place, without a reload or a modal,
 * and copies the full text to the clipboard. When the Clipboard API is missing or rejects,
 * it opens the letter and asks the officer to copy by hand.
 */
export function OrderLetter({ text, initiallyOpen = false }: OrderLetterProps) {
  const panelId = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const mountedRef = useRef(true);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
  }, []);

  function handleToggle() {
    const next = !open;
    setOpen(next);
    // The manual-copy hint points at the letter, so drop it once the letter is hidden.
    if (!next && copyState === "failed") setCopyState("idle");
  }

  async function handleCopy() {
    if (resetTimerRef.current !== null) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    let copied = false;
    const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (clipboard && typeof clipboard.writeText === "function") {
      try {
        await clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!mountedRef.current) return;

    if (copied) {
      setCopyState("copied");
      resetTimerRef.current = setTimeout(() => {
        resetTimerRef.current = null;
        setCopyState("idle");
      }, COPY_CONFIRM_MS);
    } else {
      setCopyState("failed");
      setOpen(true);
    }
  }

  const copied = copyState === "copied";

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {initiallyOpen ? null : (
          <button
            type="button"
            onClick={handleToggle}
            aria-expanded={open}
            aria-controls={panelId}
            className={PRIMARY_BUTTON}
          >
            <FilePenLine aria-hidden="true" size={18} className="shrink-0" />
            <span>{open ? "ซ่อนร่างหนังสือ" : "ร่างหนังสือสั่งยุบรวมแผนขุด (Joint Trenching Order)"}</span>
          </button>
        )}
        <button type="button" onClick={() => void handleCopy()} className={SECONDARY_BUTTON}>
          {copied ? (
            <Check aria-hidden="true" size={18} className="shrink-0" />
          ) : (
            <Copy aria-hidden="true" size={18} className="shrink-0" />
          )}
          <span>คัดลอกข้อความหนังสือ</span>
        </button>
        <p role="status" aria-live="polite" className="text-sm font-medium text-ink-2">
          {copied ? COPY_SUCCESS_TH : ""}
        </p>
      </div>

      {copyState === "failed" && (
        <div role="alert" className="flex gap-3 rounded-[14px] border border-line-strong bg-panel p-4 text-ink">
          <TriangleExclamationPoint aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-ink-2" />
          <p className="min-w-0 break-words leading-relaxed">{COPY_FAILED_TH}</p>
        </div>
      )}

      {/* Kept in the DOM so aria-controls always points at an element; hidden while closed. */}
      <div id={panelId} role="region" aria-label="ร่างหนังสือสั่งยุบรวมแผนขุด" hidden={!open}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-3">ร่างโดย AI ด่านที่ 3 และปกปิดข้อมูลส่วนบุคคลแล้ว โปรดตรวจทานก่อนลงนาม</p>
          <div className="rounded-[14px] border border-line bg-card p-6 shadow-[0_6px_24px_rgba(17,24,39,0.08)] md:p-10">
            <div className="mx-auto max-w-[72ch] whitespace-pre-wrap break-words font-letter text-[1.05rem] leading-8 text-ink">
              {text}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
