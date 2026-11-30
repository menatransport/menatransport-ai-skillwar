"use client";

import { Eye, Square, Volume2 } from "lucide-react";
import {
  TEXT_SIZE_OPTIONS,
  handleToolbarArrowKeys,
  type AccessibilityState,
} from "@/components/AccessibilityBar";

/* px minimums keep 40x40 targets in every text-size mode */
const BUTTON =
  "grid size-10 min-h-[40px] min-w-[40px] place-items-center rounded-[10px] transition-colors duration-200";

function Divider() {
  return <span aria-hidden="true" className="my-1 h-px w-6 bg-line" />;
}

/**
 * Desktop (>= 820px): vertical capsule 16px from the right edge, vertically centred.
 * Text size, colour-blind palette, voice read-out. Mobile uses the Navbar popover instead.
 */
export function SideSwitcher({ a11y }: { a11y: AccessibilityState }) {
  return (
    <div className="pointer-events-none fixed inset-y-0 right-4 z-30 hidden items-center desk:flex">
      <div className="pointer-events-auto relative flex flex-col items-end">
        <div
          role="toolbar"
          aria-orientation="vertical"
          aria-label="เครื่องมือช่วยการเข้าถึง"
          onKeyDown={(event) => handleToolbarArrowKeys(event, "vertical")}
          className="flex flex-col items-center gap-1 rounded-[14px] border border-line bg-card p-1.5 shadow-float"
        >
          {TEXT_SIZE_OPTIONS.map((option) => {
            const pressed = a11y.textSize === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-label={option.label}
                aria-pressed={pressed}
                title={option.label}
                onClick={() => a11y.setTextSize(option.value)}
                className={`${BUTTON} ${pressed ? "bg-hover text-ink" : "text-ink-3 hover:bg-hover hover:text-ink"}`}
              >
                <span aria-hidden="true" className={`${option.sampleClass} font-semibold leading-none`}>
                  ก
                </span>
              </button>
            );
          })}

          <Divider />

          <button
            type="button"
            aria-pressed={a11y.cvdPalette}
            aria-label="โหมดตาบอดสี"
            title="สลับชุดสีที่แยกแยะได้สำหรับผู้มีภาวะตาบอดสี"
            onClick={a11y.toggleCvdPalette}
            className={`${BUTTON} ${a11y.cvdPalette ? "bg-ink text-white" : "text-ink-2 hover:bg-hover hover:text-ink"}`}
          >
            <Eye size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={a11y.speaking}
            aria-label={a11y.speakLabel}
            title={a11y.speakLabel}
            onClick={a11y.toggleSpeech}
            className={`${BUTTON} ${a11y.speaking ? "bg-ink text-white" : "text-ink-2 hover:bg-hover hover:text-ink"}`}
          >
            {a11y.speaking ? <Square size={16} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
          </button>
        </div>

        {/* Speech status sits to the left of the capsule so it never covers the buttons */}
        <p
          aria-live="polite"
          className="absolute right-full top-1/2 mr-2 w-max max-w-[16rem] -translate-y-1/2 rounded-[10px] border border-line bg-card px-3 py-2 text-xs text-ink-2 shadow-float empty:hidden"
        >
          {a11y.status}
        </p>
      </div>
    </div>
  );
}
