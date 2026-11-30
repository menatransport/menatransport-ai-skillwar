"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent, KeyboardEvent } from "react";
import {
  ArrowLeftRight,
  Building2,
  CalendarRange,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Replace,
  RotateCcw,
  Ruler,
  ScanSearch,
  TextCursorInput,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  MAX_UPLOAD_BYTES,
  SUPPORTED_MIME_TYPES,
  type AnalyzeRequestBody,
  type SupportedMimeType,
} from "@/types/contract";
import { TONE_CLASSES, formatNumber } from "./uiLabels";

export interface IntakePreview {
  /** Raw text exactly as typed or pasted. Thai numerals stay unchanged (Requirement 15.3). */
  text: string;
  fileName: string | null;
}

export interface IntakeFormProps {
  /** True while an analysis is running. */
  disabled: boolean;
  onSubmit: (request: AnalyzeRequestBody, preview: IntakePreview) => void;
}

interface SelectedFile {
  file: File;
  mimeType: SupportedMimeType;
  /** Blob URL for the on-screen preview; revoked when the file is replaced or removed. */
  previewUrl: string;
}

type FileCheck = { ok: true; mimeType: SupportedMimeType } | { ok: false; message: string };
type InputMode = "file" | "text";

const FILE_ACCEPT = "application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp";
const BYTES_PER_MB = 1024 * 1024;

const MESSAGE_EMPTY_FILE = "กรุณาแนบไฟล์เอกสารโครงการก่อนส่งตรวจ หรือสลับไปแท็บวางข้อความ";
const MESSAGE_EMPTY_TEXT = "กรุณาวางข้อความรายละเอียดโครงการก่อนส่งตรวจ";
const MESSAGE_OVERSIZE = "ไฟล์มีขนาดเกิน 10 MB กรุณาลดขนาดไฟล์หรือแยกหน้าเอกสาร";
const MESSAGE_WRONG_TYPE = "รองรับเฉพาะไฟล์ PDF, PNG, JPEG และ WebP เท่านั้น";
const MESSAGE_READ_FAILED = "อ่านไฟล์ไม่สำเร็จ กรุณาเลือกไฟล์ใหม่อีกครั้ง";

const MODES: readonly { value: InputMode; label: string; Icon: typeof FileUp }[] = [
  { value: "file", label: "แนบไฟล์ PDF / รูป", Icon: FileUp },
  { value: "text", label: "วางข้อความ", Icon: TextCursorInput },
];

/** What a document needs so Stage 1 can pin the road segment (domain rules, section 2–3). */
const CHECKLIST: readonly { Icon: typeof FileUp; label: string }[] = [
  { Icon: Building2, label: "หน่วยงานเจ้าของโครงการ" },
  { Icon: MapPin, label: "ชื่อถนน ช่วงซอย หรือจุดสังเกตต้น–ปลาย" },
  { Icon: ArrowLeftRight, label: "ฝั่งถนน ซอยเลขคี่/คู่ หรือขาเข้า/ขาออก" },
  { Icon: CalendarRange, label: "ช่วงเวลาเริ่มและสิ้นสุดงาน" },
  { Icon: Ruler, label: "ลักษณะงานขุด ระยะทาง และงบประมาณ" },
];

/** Used only when the browser reports an empty MIME type (happens on some Windows setups). */
const MIME_BY_EXTENSION = new Map<string, SupportedMimeType>([
  ["pdf", "application/pdf"],
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["webp", "image/webp"],
]);

const PRIMARY_BUTTON =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-ink px-6 text-base font-semibold text-white shadow-float transition-colors duration-200 enabled:hover:bg-ink-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";
const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-[10px] border border-line-strong bg-card font-medium text-ink transition-colors duration-200 enabled:hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50";
const GHOST_BUTTON =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] px-4 font-medium text-ink-2 transition-colors duration-200 enabled:hover:bg-hover enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";
const ICON_BUTTON =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition-colors duration-200 enabled:hover:bg-hover enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-50";

function isSupportedMimeType(value: string): value is SupportedMimeType {
  return (SUPPORTED_MIME_TYPES as readonly string[]).includes(value);
}

function resolveMimeType(file: File): SupportedMimeType | null {
  if (isSupportedMimeType(file.type)) return file.type;
  if (file.type !== "") return null;
  const dot = file.name.lastIndexOf(".");
  if (dot < 0) return null;
  return MIME_BY_EXTENSION.get(file.name.slice(dot + 1).toLowerCase()) ?? null;
}

function checkFile(file: File): FileCheck {
  const mimeType = resolveMimeType(file);
  if (!mimeType) return { ok: false, message: MESSAGE_WRONG_TYPE };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: MESSAGE_OVERSIZE };
  return { ok: true, mimeType };
}

/** Reads a file as base64 without the "data:<mime>;base64," prefix. */
function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      const marker = "base64,";
      const index = typeof result === "string" ? result.indexOf(marker) : -1;
      if (typeof result !== "string" || index < 0) {
        reject(new Error("Unexpected FileReader result"));
        return;
      }
      resolve(result.slice(index + marker.length));
    };
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.onabort = () => reject(new Error("FileReader aborted"));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes > 0 && bytes < BYTES_PER_MB / 100) return "< 0.01 MB";
  return `${(bytes / BYTES_PER_MB).toFixed(2)} MB`;
}

function hasDraggedFiles(event: DragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types).includes("Files");
}

function ErrorBox({ id, message, className }: { id: string; message: string; className: string }) {
  return (
    <div
      id={id}
      role="alert"
      className={`flex items-start gap-2.5 rounded-[10px] border px-3.5 py-3 text-sm font-medium leading-relaxed ${TONE_CLASSES.clarify.badge} ${className}`}
    >
      <TriangleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
      <p className="min-w-0 break-words">{message}</p>
    </div>
  );
}

/** Shows the attached document so the officer can confirm it is the right one before sending. */
function FilePreview({ selected }: { selected: SelectedFile }) {
  const title = `ตัวอย่างเอกสาร ${selected.file.name}`;
  if (selected.mimeType === "application/pdf") {
    return (
      <object data={selected.previewUrl} type="application/pdf" aria-label={title} className="block h-[26rem] w-full bg-panel">
        <div className="grid h-full place-items-center px-6 text-center text-sm text-ink-3">
          เบราว์เซอร์นี้แสดงตัวอย่าง PDF ไม่ได้ แต่ยังส่งตรวจไฟล์ได้ตามปกติ
        </div>
      </object>
    );
  }
  return (
    <div className="grid max-h-[26rem] place-items-center overflow-auto bg-panel p-3">
      {/* Blob URL of a local file: next/image cannot optimise it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={selected.previewUrl} alt={title} className="max-h-[24rem] w-auto max-w-full rounded-[6px] object-contain shadow-float" />
    </div>
  );
}

export function IntakeForm({ disabled, onSubmit }: IntakeFormProps) {
  const [mode, setMode] = useState<InputMode>("file");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const chooseButtonRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Record<InputMode, HTMLButtonElement | null>>({ file: null, text: null });
  const submittingRef = useRef(false);
  const previewUrlRef = useRef<string | null>(null);

  const baseId = useId();
  const textareaId = `${baseId}-text`;
  const countId = `${baseId}-count`;
  const hintId = `${baseId}-hint`;
  const fileErrorId = `${baseId}-file-error`;
  const formErrorId = `${baseId}-form-error`;
  const checklistId = `${baseId}-checklist`;
  const tabId = (m: InputMode) => `${baseId}-tab-${m}`;
  const panelId = (m: InputMode) => `${baseId}-panel-${m}`;

  const busy = disabled || reading;

  // Free the last preview blob when the form unmounts.
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  /** Single place that swaps the attached file, so every old blob URL is revoked. */
  function replaceSelected(next: { file: File; mimeType: SupportedMimeType } | null) {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const previewUrl = next ? URL.createObjectURL(next.file) : null;
    previewUrlRef.current = previewUrl;
    setSelected(next && previewUrl ? { ...next, previewUrl } : null);
  }

  function switchMode(next: InputMode, focus = false) {
    setMode(next);
    setFormError(null);
    if (focus) tabRefs.current[next]?.focus();
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const index = MODES.findIndex((m) => m.value === mode);
    const last = MODES.length - 1;
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "ArrowRight" ? (index === last ? 0 : index + 1) : index === 0 ? last : index - 1;
    switchMode(MODES[next].value, true);
  }

  function acceptFile(file: File | null) {
    if (!file) return;
    setFormError(null);
    const check = checkFile(file);
    if (!check.ok) {
      // An invalid file is never kept, so the form state stays unambiguous.
      replaceSelected(null);
      setFileError(check.message);
      return;
    }
    replaceSelected({ file, mimeType: check.mimeType });
    setFileError(null);
    setStatus(`แนบไฟล์ ${file.name} แล้ว ตรวจดูตัวอย่างเอกสารก่อนส่งตรวจ`);
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.item(0) ?? null;
    // Reset so choosing the same file again still fires onChange.
    event.target.value = "";
    acceptFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    // Always cancel for file drags so the browser never opens the file in place of the app.
    event.preventDefault();
    if (busy) {
      event.dataTransfer.dropEffect = "none";
      return;
    }
    event.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    acceptFile(event.dataTransfer.files.item(0));
  }

  function handleRemoveFile() {
    replaceSelected(null);
    setFileError(null);
    setStatus("นำไฟล์ออกแล้ว");
    // The choose button mounts again once the preview is gone.
    requestAnimationFrame(() => chooseButtonRef.current?.focus());
  }

  function handleTextChange(event: ChangeEvent<HTMLTextAreaElement>) {
    // Keep the raw value: no trimming or numeral conversion (Requirement 15.3).
    setText(event.target.value);
    setFormError(null);
  }

  function handleClear() {
    setText("");
    replaceSelected(null);
    setFormError(null);
    setFileError(null);
    setDragging(false);
    setStatus("ล้างข้อมูลในแบบฟอร์มแล้ว");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || submittingRef.current) return;

    // Only the visible tab is sent, so the officer always knows what the AI reads.
    const rawText = mode === "text" ? text : "";
    const attached = mode === "file" ? selected : null;
    const hasText = rawText.trim() !== "";

    if (!hasText && !attached) {
      setFormError(mode === "file" ? MESSAGE_EMPTY_FILE : MESSAGE_EMPTY_TEXT);
      return;
    }

    let filePayload: AnalyzeRequestBody["file"] = undefined;
    if (attached) {
      const check = checkFile(attached.file);
      if (!check.ok) {
        replaceSelected(null);
        setFormError(check.message);
        return;
      }
      submittingRef.current = true;
      setReading(true);
      setFormError(null);
      setFileError(null);
      try {
        filePayload = { mimeType: check.mimeType, base64: await readFileAsBase64(attached.file) };
      } catch {
        replaceSelected(null);
        setFormError(MESSAGE_READ_FAILED);
        return;
      } finally {
        submittingRef.current = false;
        setReading(false);
      }
    }

    setFormError(null);
    setFileError(null);
    onSubmit(
      { text: hasText ? rawText : undefined, file: filePayload },
      { text: rawText, fileName: attached?.file.name ?? null },
    );
  }

  const submitLabel = disabled ? "กำลังวิเคราะห์…" : reading ? "กำลังอ่านไฟล์…" : "ส่งตรวจด้วย AI 4 ด่าน";
  const FileIcon = selected?.mimeType === "application/pdf" ? FileText : ImageIcon;
  const ready = mode === "file" ? selected !== null : text.trim() !== "";
  const readyNote =
    mode === "file"
      ? selected
        ? "ตรวจดูตัวอย่างเอกสารด้านบนให้ถูกฉบับก่อนส่งตรวจ"
        : "ยังไม่ได้แนบไฟล์"
      : text.trim()
        ? "ระบบจะส่งข้อความตามที่วางไว้ทุกตัวอักษร"
        : "ยังไม่ได้วางข้อความ";

  return (
    <form aria-busy={busy} onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-6">
      <div>
        <h2 className="text-balance text-2xl font-semibold text-ink">ยื่นตรวจแผนขุด / เอกสารโครงการใหม่</h2>
        <p className="mt-1.5 max-w-[62ch] text-sm leading-relaxed text-ink-3">
          แนบไฟล์หรือวางข้อความประกาศโครงการของหน่วยงาน เช่น กปน. กฟน. หรือสำนักงานเขต
          ระบบจะตรวจหาการขุดซ้ำซ้อนก่อนอนุมัติใบอนุญาต
        </p>
      </div>

      <div>
        <div
          role="tablist"
          aria-label="รูปแบบเอกสาร"
          onKeyDown={handleTabKeyDown}
          className="flex gap-1 rounded-[12px] border border-line bg-panel p-1"
        >
          {MODES.map(({ value, label, Icon }) => {
            const on = mode === value;
            return (
              <button
                key={value}
                ref={(el) => {
                  tabRefs.current[value] = el;
                }}
                id={tabId(value)}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={panelId(value)}
                tabIndex={on ? 0 : -1}
                onClick={() => switchMode(value)}
                className={`inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[9px] px-2 text-sm font-semibold transition-colors duration-200 ${
                  on ? "bg-card text-ink shadow-float" : "text-ink-3 hover:text-ink"
                }`}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        {/* File panel */}
        <div
          id={panelId("file")}
          role="tabpanel"
          aria-labelledby={tabId("file")}
          hidden={mode !== "file"}
          className="mt-4"
        >
          <input
            ref={inputRef}
            type="file"
            accept={FILE_ACCEPT}
            onChange={handleInputChange}
            disabled={busy}
            tabIndex={-1}
            aria-label="เลือกไฟล์เอกสารโครงการ"
            className="sr-only"
          />

          <div
            onDragEnter={handleDragOver}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`relative overflow-hidden rounded-[14px] transition-colors duration-200 ${
              selected
                ? `border ${dragging ? "border-ink" : "border-line-strong"} bg-card`
                : `border-2 border-dashed ${dragging ? "border-ink bg-hover" : "border-line-strong bg-panel"}`
            } ${busy ? "opacity-60" : ""}`}
          >
            {selected ? (
              <>
                <div className="flex min-w-0 items-center gap-3 border-b border-line py-2 pl-3.5 pr-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-panel text-ink-2">
                    <FileIcon aria-hidden size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink" title={selected.file.name}>
                      <span className="sr-only">ไฟล์ที่แนบ </span>
                      {selected.file.name}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-ink-3">{formatFileSize(selected.file.size)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={busy}
                    className={`${SECONDARY_BUTTON} h-10 shrink-0 px-3 text-sm`}
                  >
                    <Replace aria-hidden size={16} />
                    <span>เปลี่ยนไฟล์</span>
                  </button>
                  <button type="button" onClick={handleRemoveFile} disabled={busy} aria-label="นำไฟล์ออก" className={ICON_BUTTON}>
                    <X aria-hidden size={18} />
                  </button>
                </div>
                <FilePreview selected={selected} />
                {dragging ? (
                  <div className="absolute inset-0 grid place-items-center bg-card/85 text-base font-medium text-ink">
                    วางไฟล์เพื่อแทนที่ฉบับเดิม
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center gap-3 px-4 py-10 text-center">
                <span className="grid size-14 place-items-center rounded-full border border-line bg-card text-ink-2 shadow-float">
                  <FileUp aria-hidden size={24} />
                </span>
                <p className="text-base font-semibold text-ink">ลากไฟล์ใบคำขอขุดมาวางที่นี่</p>
                <button
                  ref={chooseButtonRef}
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  aria-describedby={fileError ? `${hintId} ${fileErrorId}` : hintId}
                  className={`${SECONDARY_BUTTON} h-11 px-5`}
                >
                  หรือเลือกไฟล์จากเครื่อง
                </button>
                <p id={hintId} className="text-sm text-ink-3">
                  PDF, PNG, JPEG, WebP ขนาดไม่เกิน 10 MB · แสดงตัวอย่างให้ตรวจก่อนส่ง
                </p>
              </div>
            )}
          </div>

          <div aria-live="polite">
            {fileError ? <ErrorBox id={fileErrorId} message={fileError} className="mt-3" /> : null}
          </div>
        </div>

        {/* Text panel */}
        <div
          id={panelId("text")}
          role="tabpanel"
          aria-labelledby={tabId("text")}
          hidden={mode !== "text"}
          className="mt-4"
        >
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <label htmlFor={textareaId} className="text-sm font-semibold text-ink">
              ข้อความรายละเอียดโครงการ
            </label>
            <span id={countId} className="shrink-0 text-xs text-ink-3">
              <span className="font-mono tabular-nums">{formatNumber(text.length)}</span> ตัวอักษร
            </span>
          </div>
          <textarea
            id={textareaId}
            value={text}
            onChange={handleTextChange}
            readOnly={busy}
            rows={10}
            spellCheck={false}
            aria-describedby={formError ? `${countId} ${checklistId} ${formErrorId}` : `${countId} ${checklistId}`}
            placeholder="วางข้อความประกาศหรือรายละเอียดโครงการ เช่น หน่วยงาน ถนน ช่วงซอย จุดสังเกต ฝั่งถนน ระยะเวลา และงบประมาณ"
            className="block min-h-64 w-full resize-y rounded-[12px] border border-line-strong bg-card px-4 py-3.5 text-base leading-relaxed text-ink transition-colors duration-200 placeholder:text-ink-3 hover:border-ink-3 read-only:bg-panel read-only:text-ink-2"
          />
        </div>
      </div>

      <section aria-labelledby={`${checklistId}-title`} className="rounded-[14px] bg-panel px-4 py-4">
        <h3 id={`${checklistId}-title`} className="text-sm font-semibold text-ink">
          เอกสารควรระบุให้ครบ
        </h3>
        <ul id={checklistId} className="mt-3 grid gap-x-5 gap-y-2.5 sm:grid-cols-2">
          {CHECKLIST.map(({ Icon, label }) => (
            <li key={label} className="flex items-start gap-2.5 text-sm leading-snug text-ink-2">
              <Icon aria-hidden size={16} className="mt-0.5 shrink-0 text-ink-3" />
              <span>{label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-ink-3">
          หากไม่ระบุช่วงซอยหรือจุดสังเกต ระบบจะขอข้อมูลเพิ่มเติมแทนการตัดสินผล
        </p>
      </section>

      <div className="border-t border-line pt-5">
        <div aria-live="polite">
          {formError ? <ErrorBox id={formErrorId} message={formError} className="mb-3" /> : null}
          <p className="sr-only">{status}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <p className={`flex-1 text-sm ${ready ? "text-ink-2" : "text-ink-3"}`}>{readyNote}</p>
          <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:gap-2">
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              {busy ? (
                <Loader2 aria-hidden size={18} className="animate-spin" />
              ) : (
                <ScanSearch aria-hidden size={18} />
              )}
              <span>{submitLabel}</span>
            </button>
            <button type="button" onClick={handleClear} disabled={busy} className={GHOST_BUTTON}>
              <RotateCcw aria-hidden size={18} />
              <span>ล้างข้อมูล</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
