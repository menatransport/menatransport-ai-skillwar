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
  formatNumber,
} from "@/components/uiLabels";
import type { CommandCase } from "./caseModel";

export interface DashboardDialogProps {
  open: boolean;
  onClose: () => void;
  /** All loaded relevant cases (filters ignored, so totals stay stable) */
  cases: readonly CommandCase[];
  levelCounts: Record<ConflictLevel, number>;
  agencyCounts: Record<AgencyGroup, number>;
}

const million = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-[12px] border border-line bg-panel px-4 py-3">
      <dt className="text-xs font-medium text-ink-3">{label}</dt>
      <dd className="mt-1 text-ink">
        <span className="font-mono text-2xl font-semibold tabular-nums">{value}</span>
        {unit ? <span className="ml-1 text-sm text-ink-3">{unit}</span> : null}
      </dd>
    </div>
  );
}

/** A labelled horizontal bar: the label and number carry the meaning, the bar only shows proportion. */
function BarRow({ label, count, total, dotClass }: { label: string; count: number; total: number; dotClass: string }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <li className="grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)_3rem] items-center gap-3 text-sm max-desk:grid-cols-[minmax(0,1fr)_3rem]">
      <span className="flex min-w-0 items-center gap-2 text-ink">
        <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${dotClass}`} />
        <span className="truncate">{label}</span>
      </span>
      <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-hover max-desk:hidden">
        <span className={`block h-full rounded-full ${dotClass}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="text-right font-mono tabular-nums text-ink">{formatNumber(count)}</span>
    </li>
  );
}

/** Overview computed from the loaded cases only. With no cases it says so instead of showing zeros as results. */
export function DashboardDialog({ open, onClose, cases, levelCounts, agencyCounts }: DashboardDialogProps) {
  const total = cases.length;
  const savings = cases.reduce(
    (sum, c) => sum + (Number.isFinite(c.result.savingsEstimateTHB) && c.result.savingsEstimateTHB > 0 ? c.result.savingsEstimateTHB : 0),
    0,
  );
  const overlapMeters = cases.reduce(
    (sum, c) =>
      sum + c.result.conflicts.reduce((s, e) => s + (Number.isFinite(e.overlapMeters) && e.overlapMeters > 0 ? e.overlapMeters : 0), 0),
    0,
  );
  const agencies = AGENCY_GROUPS.filter((g) => agencyCounts[g] > 0);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="แดชบอร์ดภาพรวม"
      widthClass="desk:max-w-[46rem]"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-11 items-center rounded-[10px] bg-ink px-5 font-semibold text-white transition-colors duration-200 hover:bg-ink-2"
        >
          กลับไปที่แผนที่
        </button>
      }
    >
      {total === 0 ? (
        <p className="py-6 text-center text-ink-3">ยังไม่มีเคสที่วิเคราะห์แล้ว ยื่นเอกสารใบแรกเพื่อเริ่มดูภาพรวม</p>
      ) : (
        <div className="flex flex-col gap-6">
          <dl className="grid grid-cols-2 gap-3 desk:grid-cols-4">
            <Stat label="เคสที่ตรวจแล้ว" value={formatNumber(total)} unit="เคส" />
            <Stat label="ต้องระงับ / ยุบรวม" value={formatNumber(levelCounts.CRITICAL)} unit="เคส" />
            <Stat label="งบซ่อมผิวที่ประหยัดได้รวม" value={million.format(savings / 1_000_000)} unit="ล้านบาท" />
            <Stat label="ระยะขุดซ้ำซ้อนรวม" value={formatNumber(overlapMeters)} unit="ม." />
          </dl>

          <section aria-labelledby="dash-levels">
            <h3 id="dash-levels" className="mb-2.5 text-sm font-semibold text-ink">
              แยกตามระดับความเร่งด่วน
            </h3>
            <ul className="flex flex-col gap-2">
              {LEVEL_ORDER.map((level) => (
                <BarRow
                  key={level}
                  label={LEVEL_META[level].labelTh}
                  count={levelCounts[level]}
                  total={total}
                  dotClass={TONE_CLASSES[LEVEL_META[level].tone].dot}
                />
              ))}
            </ul>
          </section>

          <section aria-labelledby="dash-agencies">
            <h3 id="dash-agencies" className="mb-2.5 text-sm font-semibold text-ink">
              แยกตามหน่วยงานผู้ยื่น
            </h3>
            {agencies.length === 0 ? (
              <p className="text-sm text-ink-3">ยังไม่มีเคสที่ระบุหน่วยงานได้</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {agencies.map((g) => (
                  <BarRow key={g} label={AGENCY_GROUP_TH[g]} count={agencyCounts[g]} total={total} dotClass={AGENCY_DOT_CLASS[g]} />
                ))}
              </ul>
            )}
          </section>

          <p className="text-xs text-ink-3">คำนวณจากเคสที่บันทึกในระบบเท่านั้น ไม่รวมเอกสารที่ระบบตัดสินว่าไม่เกี่ยวข้อง</p>
        </div>
      )}
    </Dialog>
  );
}
