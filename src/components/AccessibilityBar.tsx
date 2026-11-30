"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Eye, Square, Volume2 } from "lucide-react";

/**
 * Accessibility settings: colour-blind palette, text size 14/16/18, Thai voice read-out.
 * Call useAccessibility once per page and pass the result to every control that shows it
 * (desktop SideSwitcher and the mobile popover), so there is a single source of state.
 */

export type TextSize = "14" | "16" | "18";

export const TEXT_SIZE_OPTIONS: readonly { value: TextSize; label: string; sampleClass: string }[] = [
  { value: "14", label: "ขนาดตัวอักษร 14 พิกเซล", sampleClass: "text-[13px]" },
  { value: "16", label: "ขนาดตัวอักษร 16 พิกเซล", sampleClass: "text-[16px]" },
  { value: "18", label: "ขนาดตัวอักษร 18 พิกเซล", sampleClass: "text-[19px]" },
];

const MSG_UNSUPPORTED = "เบราว์เซอร์นี้ไม่รองรับการอ่านออกเสียง";
const MSG_NO_THAI_VOICE = "ไม่พบเสียงภาษาไทยในเครื่อง อาจอ่านออกเสียงได้ไม่ชัด";
const MSG_NOTHING_TO_READ = "ยังไม่มีข้อความให้อ่านออกเสียง";
const MSG_SPEECH_FAILED = "ไม่สามารถอ่านออกเสียงได้ในขณะนี้";

export interface AccessibilityState {
  cvdPalette: boolean;
  toggleCvdPalette: () => void;
  textSize: TextSize;
  setTextSize: (size: TextSize) => void;
  speaking: boolean;
  speakLabel: string;
  toggleSpeech: () => void;
  /** Polite status line for the speech feature; empty when there is nothing to say. */
  status: string;
}

/**
 * Current value of an attribute on <html>. Lets a remounted page pick up the
 * mode the user already chose. On the server and on first load the attribute
 * is absent, so the hydrated output matches the server output.
 */
function readHtmlAttribute(name: string): string | null {
  return typeof document === "undefined" ? null : document.documentElement.getAttribute(name);
}

/** speechText must be text that is also visible on screen. */
export function useAccessibility(speechText: string): AccessibilityState {
  const [cvdPalette, setCvdPalette] = useState(() => readHtmlAttribute("data-palette") === "cvd");
  const [textSize, setTextSize] = useState<TextSize>(() => {
    const current = readHtmlAttribute("data-text-size");
    return current === "14" || current === "18" ? current : "16";
  });
  const [speaking, setSpeaking] = useState(false);
  const [status, setStatus] = useState("");
  /** The utterance currently owned by this page; stale end/error events are ignored. */
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (cvdPalette) root.setAttribute("data-palette", "cvd");
    else root.removeAttribute("data-palette");
  }, [cvdPalette]);

  useEffect(() => {
    const root = document.documentElement;
    if (textSize === "16") root.removeAttribute("data-text-size");
    else root.setAttribute("data-text-size", textSize);
  }, [textSize]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    // Chromium loads voices lazily; asking once here lets the first click find a Thai voice.
    synth.getVoices();
    return () => synth.cancel();
  }, []);

  function toggleSpeech() {
    if (!("speechSynthesis" in window)) {
      setStatus(MSG_UNSUPPORTED);
      return;
    }
    const synth = window.speechSynthesis;

    if (speaking) {
      utteranceRef.current = null;
      synth.cancel();
      setSpeaking(false);
      setStatus("");
      return;
    }

    const text = speechText.trim();
    if (!text) {
      setStatus(MSG_NOTHING_TO_READ);
      return;
    }

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "th-TH";
    utterance.rate = 0.95;
    const thaiVoice = synth.getVoices().find((voice) => voice.lang.toLowerCase().startsWith("th"));
    if (thaiVoice) utterance.voice = thaiVoice;

    utterance.onend = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setSpeaking(false);
    };
    utterance.onerror = (event) => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setSpeaking(false);
      if (event.error !== "interrupted" && event.error !== "canceled") setStatus(MSG_SPEECH_FAILED);
    };

    utteranceRef.current = utterance;
    try {
      synth.speak(utterance);
    } catch {
      utteranceRef.current = null;
      setStatus(MSG_SPEECH_FAILED);
      return;
    }
    setSpeaking(true);
    setStatus(thaiVoice ? "" : MSG_NO_THAI_VOICE);
  }

  return {
    cvdPalette,
    toggleCvdPalette: () => setCvdPalette((on) => !on),
    textSize,
    setTextSize,
    speaking,
    speakLabel: speaking ? "หยุดอ่าน" : "อ่านออกเสียง",
    toggleSpeech,
    status,
  };
}

/** Arrow keys, Home and End move focus between the buttons of a toolbar (Tab still works too). */
export function handleToolbarArrowKeys(event: KeyboardEvent<HTMLElement>, orientation: "horizontal" | "vertical") {
  const prevKey = orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";
  const nextKey = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
  if (![prevKey, nextKey, "Home", "End"].includes(event.key)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
  const current = buttons.findIndex((button) => button === document.activeElement);
  if (current === -1) return;
  event.preventDefault();
  const last = buttons.length - 1;
  let next = current;
  if (event.key === "Home") next = 0;
  else if (event.key === "End") next = last;
  else if (event.key === nextKey) next = current === last ? 0 : current + 1;
  else next = current === 0 ? last : current - 1;
  buttons[next]?.focus();
}

/* min-h/min-w in px keep targets at 40px even in the 14px text-size mode (h-10 is rem-based). */
const BUTTON_BASE =
  "inline-flex h-10 min-h-[40px] min-w-[40px] items-center justify-center gap-2 rounded-[10px] text-sm font-medium transition-colors duration-200";
const BUTTON_OFF = "text-ink-2 hover:bg-hover hover:text-ink";
const BUTTON_ON = "bg-ink text-white";

function buttonClass(pressed: boolean, extra = ""): string {
  return `${BUTTON_BASE} ${pressed ? BUTTON_ON : BUTTON_OFF} ${extra}`;
}

/** Horizontal layout with text labels; used inside the mobile display popover. */
export function AccessibilityBar({ a11y }: { a11y: AccessibilityState }) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="mb-1.5 text-xs font-medium text-ink-3">ขนาดตัวอักษร</p>
        <div
          role="group"
          aria-label="ขนาดตัวอักษร"
          onKeyDown={(event) => handleToolbarArrowKeys(event, "horizontal")}
          className="flex gap-1 rounded-[12px] bg-hover p-1"
        >
          {TEXT_SIZE_OPTIONS.map((option) => {
            const pressed = a11y.textSize === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-label={option.label}
                aria-pressed={pressed}
                onClick={() => a11y.setTextSize(option.value)}
                className={`${BUTTON_BASE} flex-1 ${pressed ? "bg-card text-ink shadow-float" : "text-ink-2"}`}
              >
                <span aria-hidden="true" className={`${option.sampleClass} font-semibold leading-none`}>
                  ก
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        aria-pressed={a11y.cvdPalette}
        onClick={a11y.toggleCvdPalette}
        className={buttonClass(a11y.cvdPalette, "justify-start border border-line px-3")}
      >
        <Eye size={18} aria-hidden="true" className="shrink-0" />
        โหมดตาบอดสี
      </button>

      <button
        type="button"
        aria-pressed={a11y.speaking}
        onClick={a11y.toggleSpeech}
        className={buttonClass(a11y.speaking, "justify-start border border-line px-3")}
      >
        {a11y.speaking ? (
          <Square size={16} aria-hidden="true" className="shrink-0" />
        ) : (
          <Volume2 size={18} aria-hidden="true" className="shrink-0" />
        )}
        {a11y.speakLabel}
      </button>

      <p aria-live="polite" className="text-xs text-ink-3 empty:hidden">
        {a11y.status}
      </p>
    </div>
  );
}
