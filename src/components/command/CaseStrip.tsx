"use client";

import { useEffect, useRef } from "react";
import { FilePlus2, RotateCcw, TriangleAlert } from "lucide-react";
import type { CaseEntry, CommandCase } from "./caseModel";
import {
  AGENCY_SHORT_TH,
  LEVEL_META,
  LEVEL_ORDER,
  TONE_CLASSES,
  formatNumber,
} from "@/components/uiLabels";

export interface CaseStripProps {
  cases: readonly CommandCase[];
  /** Entries still loading or failed (shown as placeholder cards) */
  pending: readonly CaseEntry[];
  selectedId: string | null;
  onSelect: (caseId: string) => void;
  onRetry: (caseId: string) => void;
  /** No case at all vs none matching the filters */
  emptyKind: "none" | "filtered" | null;
  listLoading: boolean;
  onNewDocument: () => void;
  onClearFilters: () => void;
}

const CARD = "w-[16.85rem] shrink-0 rounded-[14px] border bg-card text-start shadow-float max-desk:w-full";
const millionFormatter = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

function Legend() {
  return (
    <ul aria-label="ระดับความเร่งด่วน" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-full bg-card/90 px-3 py-1 text-[0.72rem] text-ink-2">
      {LEVEL_ORDER.map((level) => (
        <li key={level} className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden="true" className={`size-2 rounded-full ${TONE_CLASSES[LEVEL_META[level].tone].dot}`} />
          {LEVEL_META[level].labelTh}
        </li>
      ))}
    </ul>
  );
}

export function CaseStrip({
  cases,
  pending,
  selectedId,
  onSelect,
  onRetry,
  emptyKind,
  listLoading,
  onNewDocument,
  onClearFilters,
}: CaseStripProps) {
  const scrollerRef = useRef<HTMLUListElement>(null);

  // Keep the selected card in view
  useEffect(() => {
    if (!selectedId) return;
    const el = scrollerRef.current?.querySelector<HTMLElement>(`[data-case-id="${CSS.escape(selectedId)}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [selectedId]);

  return (
    <section aria-labelledby="case-strip-heading" className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="case-strip-heading" className="rounded-full bg-card/90 px-3 py-1 text-sm font-semibold text-ink">
          รายการที่ AI พบ · <span className="font-mono tabular-nums">{formatNumber(cases.length)}</span>
        </h2>
        <Legend />
      </div>

      <ul
        ref={scrollerRef}
        className="scrollbar-none flex gap-3 overflow-x-auto pb-1 max-desk:flex-col max-desk:overflow-visible"
      >
        {cases.map((c) => {
          const meta = LEVEL_META[c.result.conflictLevel];
          const tone = TONE_CLASSES[meta.tone];
          const selected = c.caseId === selectedId;
          const loc = c.result.roadLocation;
          const savings = c.result.savingsEstimateTHB;
          return (
            <li key={c.caseId} data-case-id={c.caseId} className="shrink-0">
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(c.caseId)}
                className={`${CARD} flex h-full flex-col gap-1 px-3.5 py-3 transition-[border-color,box-shadow] duration-200 hover:shadow-lift ${
                  selected ? "border-2 border-ink px-[calc(0.875rem-1px)] py-[calc(0.75rem-1px)]" : "border-line"
                }`}
              >
                <span className="flex items-center gap-1.5 text-[0.72rem] text-ink-3">
                  <span
                    className={`grid size-[1.125rem] place-items-center rounded-full font-mono text-[0.65rem] font-semibold ${tone.onDot} ${tone.dot}`}
                  >
                    {c.number}
                  </span>
                  <span className={`font-semibold ${tone.text}`}>{meta.labelTh}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">
                    {(c.result.agencyGroup ? AGENCY_SHORT_TH[c.result.agencyGroup] : null) ?? c.result.agency}
                  </span>
                  <span className="ml-auto font-mono tabular-nums text-ink-2">{formatNumber(c.result.conflictScore)}</span>
                </span>
                <span className="line-clamp-1 font-semibold text-ink">
                  {c.roadName}
                  {loc?.soiRange ? <span className="font-normal text-ink-2"> · {loc.soiRange}</span> : null}
                </span>
                <span className="line-clamp-1 text-[0.8rem] text-ink-3">
                  {c.result.conflicts.length > 0
                    ? `ทับซ้อน ${formatNumber(c.result.conflicts.length)} โครงการ`
                    : "ไม่พบโครงการทับซ้อน"}
                  {Number.isFinite(savings) && savings > 0 ? ` · ประหยัด ${millionFormatter.format(savings / 1_000_000)} ล้านบาท` : ""}
                </span>
              </button>
            </li>
          );
        })}

        {pending.map((entry) =>
          entry.status === "error" ? (
            <li key={entry.caseId} className="shrink-0">
              <div className={`${CARD} flex h-full flex-col gap-2 border-line px-3.5 py-3`}>
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-2">
                  <TriangleAlert size={15} aria-hidden="true" className="shrink-0 text-clarify" />
                  โหลดเคสไม่สำเร็จ
                </span>
                <span className="truncate font-mono text-xs text-ink-3">{entry.caseId}</span>
                <button
                  type="button"
                  onClick={() => onRetry(entry.caseId)}
                  className="inline-flex h-9 w-max items-center gap-1.5 rounded-[10px] border border-line-strong px-3 text-sm font-semibold text-ink transition-colors duration-200 hover:bg-hover"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  โหลดอีกครั้ง
                </button>
              </div>
            </li>
          ) : (
            <li key={entry.caseId} aria-hidden="true" className="shrink-0">
              <div className={`${CARD} flex h-[5.6rem] flex-col justify-center gap-2 border-line px-3.5`}>
                <span className="h-2.5 w-24 animate-pulse rounded-full bg-hover" />
                <span className="h-3 w-40 animate-pulse rounded-full bg-hover" />
                <span className="h-2.5 w-32 animate-pulse rounded-full bg-hover" />
              </div>
            </li>
          ),
        )}

        {listLoading && cases.length === 0 && pending.length === 0
          ? [0, 1, 2].map((i) => (
              <li key={`sk-${i}`} aria-hidden="true" className="shrink-0">
                <div className={`${CARD} h-[5.6rem] animate-pulse border-line`} />
              </li>
            ))
          : null}

        {emptyKind === "none" && !listLoading ? (
          <li className="shrink-0">
            <div className={`${CARD} flex flex-col gap-2 border-line px-4 py-3.5 desk:w-[22rem]`}>
              <p className="font-semibold text-ink">ยังไม่มีเคสบนแผนที่</p>
              <p className="text-sm text-ink-3">ยื่นใบคำขอขุดหรือประกาศโครงการใบแรก แล้วผลวิเคราะห์จะขึ้นที่นี่</p>
              <button
                type="button"
                onClick={onNewDocument}
                className="mt-1 inline-flex h-10 w-max items-center gap-2 rounded-[10px] bg-ink px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-ink-2"
              >
                <FilePlus2 size={16} aria-hidden="true" />
                ยื่นเอกสารใบแรก
              </button>
            </div>
          </li>
        ) : null}

        {emptyKind === "filtered" ? (
          <li className="shrink-0">
            <div className={`${CARD} flex flex-col gap-2 border-line px-4 py-3.5`}>
              <p className="font-semibold text-ink">ไม่มีเคสตรงกับตัวกรองหรือคำค้น</p>
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex h-9 w-max items-center rounded-[10px] border border-line-strong px-3 text-sm font-semibold text-ink transition-colors duration-200 hover:bg-hover"
              >
                ล้างตัวกรองและคำค้น
              </button>
            </div>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
