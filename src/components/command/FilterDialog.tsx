"use client";

import type { AgencyGroup, ConflictLevel } from "@/types/contract";
import { Dialog } from "@/components/shell/Dialog";
import {
  AGENCY_DOT_CLASS,
  AGENCY_GROUPS,
  AGENCY_GROUP_TH,
  LEVEL_META,
  LEVEL_ORDER,
  TONE_CLASSES,
} from "@/components/uiLabels";
import type { CaseFilters } from "./caseModel";

export interface FilterDialogProps {
  open: boolean;
  onClose: () => void;
  filters: CaseFilters;
  onChange: (filters: CaseFilters) => void;
  /** Number of cases per level / agency, so empty options read as such */
  levelCounts: Record<ConflictLevel, number>;
  agencyCounts: Record<AgencyGroup, number>;
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

const OPTION =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] border border-line px-3 py-2 transition-colors duration-200 hover:bg-hover has-[:checked]:border-ink has-[:checked]:bg-panel";

/** Filters apply live; "ล้างทั้งหมด" resets. Empty selection in a group means "all". */
export function FilterDialog({ open, onClose, filters, onChange, levelCounts, agencyCounts }: FilterDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ตัวกรองเคส"
      footer={
        <>
          <button
            type="button"
            onClick={() => onChange({ levels: [], agencies: [] })}
            className="inline-flex h-11 items-center rounded-[10px] px-4 font-semibold text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink"
          >
            ล้างทั้งหมด
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 items-center rounded-[10px] bg-ink px-5 font-semibold text-white transition-colors duration-200 hover:bg-ink-2"
          >
            เสร็จ
          </button>
        </>
      }
    >
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink">ระดับความเร่งด่วน</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {LEVEL_ORDER.map((level) => {
            const meta = LEVEL_META[level];
            return (
              <label key={level} className={OPTION}>
                <input
                  type="checkbox"
                  checked={filters.levels.includes(level)}
                  onChange={() => onChange({ ...filters, levels: toggle(filters.levels, level) })}
                  className="size-4 accent-[var(--ink)]"
                />
                <span aria-hidden="true" className={`size-2.5 rounded-full ${TONE_CLASSES[meta.tone].dot}`} />
                <span className="min-w-0 flex-1 text-sm text-ink">{meta.labelTh}</span>
                <span className="font-mono text-xs tabular-nums text-ink-3">{levelCounts[level]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-semibold text-ink">หน่วยงานผู้ยื่น</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {AGENCY_GROUPS.map((group) => (
            <label key={group} className={OPTION}>
              <input
                type="checkbox"
                checked={filters.agencies.includes(group)}
                onChange={() => onChange({ ...filters, agencies: toggle(filters.agencies, group) })}
                className="size-4 accent-[var(--ink)]"
              />
              <span
                aria-hidden="true"
                className={`size-2.5 shrink-0 rounded-full ${AGENCY_DOT_CLASS[group]} ${group === "PTT" ? "outline-1 outline-dashed outline-offset-1 outline-agency-ptt" : ""}`}
              />
              <span className="min-w-0 flex-1 text-sm leading-snug text-ink">{AGENCY_GROUP_TH[group]}</span>
              <span className="font-mono text-xs tabular-nums text-ink-3">{agencyCounts[group]}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </Dialog>
  );
}
