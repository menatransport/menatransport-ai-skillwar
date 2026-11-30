"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, FileUp, Map as MapIcon, Search, X } from "lucide-react";
import { AccessibilityBar, type AccessibilityState } from "@/components/AccessibilityBar";

export type AppView = "intake" | "command";

export interface NavbarProps {
  view: AppView;
  onViewChange: (view: AppView) => void;
  a11y: AccessibilityState;
  /** Case search on the Command view (road, soi, district, agency) */
  query: string;
  onQueryChange: (value: string) => void;
}

/** True when a key press belongs to a field the user is typing in. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  // "/" jumps to the search field from anywhere on the Command view
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div role="search" className="group relative w-full desk:w-[18rem]">
      <Search
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 transition-colors duration-200 group-focus-within:text-ink"
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
        aria-label="ค้นหาเคสตามถนน ซอย เขต หรือหน่วยงาน"
        aria-keyshortcuts="/"
        placeholder="ค้นหาถนน ซอย เขต หน่วยงาน"
        className="peer h-10 w-full rounded-[10px] border border-line bg-panel pl-9 pr-10 text-sm text-ink transition-[background-color,border-color,box-shadow] duration-200 placeholder:text-ink-3 hover:border-line-strong focus:border-line-strong focus:bg-card focus:shadow-float [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          aria-label="ล้างคำค้นหา"
          className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-[7px] text-ink-3 transition-colors duration-200 hover:bg-hover hover:text-ink"
        >
          <X size={15} aria-hidden="true" />
        </button>
      ) : (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-1/2 hidden h-6 min-w-6 -translate-y-1/2 place-items-center rounded-[6px] border border-line-strong bg-card px-1.5 font-mono text-[0.72rem] leading-none text-ink-3 desk:grid peer-focus:opacity-0"
        >
          /
        </kbd>
      )}
    </div>
  );
}

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="relative grid size-[38px] shrink-0 place-items-center overflow-hidden rounded-[10px] bg-ink shadow-[0_1px_2px_rgb(17_24_39/0.2),inset_0_1px_0_rgb(255_255_255/0.12)]"
    >
      {/* scan frame + trend line */}
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
        <path d="M6 15l4-6 4 4 4-5" />
      </svg>
      {/* X-ray sweep: crosses the mark once when the brand is hovered */}
      <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.28),transparent)] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/brand:translate-x-[300%]" />
    </span>
  );
}

const VIEWS: readonly { value: AppView; label: string; Icon: typeof MapIcon }[] = [
  { value: "command", label: "ศูนย์บัญชาการ", Icon: MapIcon },
  { value: "intake", label: "ยื่นตรวจแผนขุด", Icon: FileUp },
];

/** Segmented view switch; the dark pill slides to the active tab. */
function ViewSwitch({ view, onViewChange }: { view: AppView; onViewChange: (view: AppView) => void }) {
  const navRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Partial<Record<AppView, HTMLButtonElement | null>>>({});
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  const measure = useCallback(() => {
    const tab = tabRefs.current[view];
    if (tab) setPill({ x: tab.offsetLeft, w: tab.offsetWidth });
  }, [view]);

  useLayoutEffect(() => {
    measure();
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    // Text-size switch and breakpoint changes resize the tabs
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <nav
      ref={navRef}
      aria-label="สลับมุมมอง"
      className="relative flex w-full gap-1 rounded-[12px] border border-line bg-panel p-1 desk:w-auto"
    >
      {pill ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-0 rounded-[9px] bg-ink shadow-[0_2px_6px_rgb(17_24_39/0.22)] transition-[transform,width] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
        />
      ) : null}
      {VIEWS.map(({ value, label, Icon }) => {
        const active = view === value;
        return (
          <button
            key={value}
            ref={(el) => {
              tabRefs.current[value] = el;
            }}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => onViewChange(value)}
            className={`relative inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[9px] px-4 text-sm font-semibold transition-colors duration-300 desk:flex-none ${
              active
                ? `text-white ${pill ? "" : "bg-ink"}`
                : "text-ink-2 hover:bg-hover hover:text-ink"
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}

/** Mobile only: one "ก ▾" button opening the accessibility controls. */
function DisplayMenu({ a11y }: { a11y: AccessibilityState }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative desk:hidden">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="การแสดงผลและการช่วยเข้าถึง"
        onClick={() => setOpen((v) => !v)}
        className={`flex h-10 min-h-[40px] items-center gap-1.5 rounded-[10px] border pl-3 pr-2 text-ink transition-colors duration-200 ${
          open ? "border-line-strong bg-hover" : "border-line bg-panel"
        }`}
      >
        <span aria-hidden="true" className="text-[15px] font-semibold leading-none">
          ก
        </span>
        <ChevronDown size={14} aria-hidden="true" className={`text-ink-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div
          id={panelId}
          className="absolute right-0 top-full z-40 mt-2 w-[15rem] rounded-[14px] border border-line bg-card p-3 shadow-lift"
        >
          <AccessibilityBar a11y={a11y} />
        </div>
      ) : null}
    </div>
  );
}

export function Navbar({ view, onViewChange, a11y, query, onQueryChange }: NavbarProps) {
  return (
    <header className="relative z-20 flex flex-wrap items-center gap-x-3 gap-y-3 bg-card desk:gap-x-6 px-4 py-3 shadow-[0_1px_0_var(--line),0_6px_16px_-10px_rgb(17_24_39/0.18)] desk:px-5">
      <button
        type="button"
        onClick={() => onViewChange("command")}
        aria-label="เอกซเรย์ถนน กทม. กลับไปศูนย์บัญชาการ"
        className="group/brand flex min-w-0 flex-1 items-center gap-3 rounded-[12px] text-left desk:flex-none"
      >
        <BrandMark />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[1.08rem] font-bold leading-tight tracking-[-0.01em] text-ink">
            เอกซเรย์ถนน
            <span className="rounded-[6px] bg-ink/[0.06] px-1.5 py-px text-[0.8rem] font-semibold text-ink-2">กทม.</span>
          </span>
          <span className="mt-0.5 block truncate text-[0.78rem] leading-snug text-ink-3">ตรวจแผนขุดข้าม 7 หน่วยงาน ก่อนเซ็นอนุญาต</span>
        </span>
      </button>

      <div className="shrink-0 desk:hidden">
        <DisplayMenu a11y={a11y} />
      </div>

      <div className="flex w-full flex-wrap items-center gap-2 desk:ml-auto desk:w-auto desk:flex-nowrap desk:gap-3">
        {view === "command" ? (
          <>
            <SearchBox value={query} onChange={onQueryChange} />
            <span aria-hidden="true" className="hidden h-6 w-px bg-line desk:block" />
          </>
        ) : null}
        <ViewSwitch view={view} onViewChange={onViewChange} />
      </div>

      {/* Lane marking along the bottom edge: the product's subject, drawn as the header's rule */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[repeating-linear-gradient(90deg,var(--line-strong)_0_18px,transparent_18px_30px)]"
      />
    </header>
  );
}
