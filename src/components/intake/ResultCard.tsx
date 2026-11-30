"use client";

import { ArrowRight, Flame, Landmark, MapPin, ShieldAlert } from "lucide-react";
import type { AnalyzeApiResponse } from "@/types/contract";
import {
  AGENCY_DOT_CLASS,
  AGENCY_GROUP_TH,
  LEVEL_META,
  ROAD_SIDE_TH,
  TONE_CLASSES,
  formatBaht,
  formatNumber,
  isWarrantyConflict,
  roadDisplayName,
} from "@/components/uiLabels";

export interface ResultCardProps {
  response: AnalyzeApiResponse;
  onOpen: () => void;
}

function clampPercent(n: number): number {
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
}

/**
 * Summary of the latest analysis on the Intake view. Every value comes from the
 * API response. Reading order: level + score first, savings second, location third.
 */
export function ResultCard({ response, onOpen }: ResultCardProps) {
  const { result, caseId } = response;
  const meta = LEVEL_META[result.conflictLevel];
  const tone = TONE_CLASSES[meta.tone];
  const location = result.roadLocation;
  const conflicts = Array.isArray(result.conflicts) ? result.conflicts : [];
  const clarify = result.conflictLevel === "NEEDS_CLARIFICATION";
  const hasWarranty = conflicts.some(isWarrantyConflict);
  const group = result.agencyGroup;
  const agencyName = (group ? AGENCY_GROUP_TH[group] : null) ?? (result.agency || "ไม่ระบุหน่วยงาน");

  const flags = [
    hasWarranty ? { Icon: ShieldAlert, text: "ชนถนนในระยะค้ำประกัน" } : null,
    result.pttMarkingRequired ? { Icon: Flame, text: "ต้องให้ ปตท. ชี้แนวท่อก๊าซ" } : null,
    result.jurisdictionAlert ? { Icon: Landmark, text: "เขตทางข้ามหน่วยงาน" } : null,
  ].filter((f): f is NonNullable<typeof f> => f !== null);

  return (
    <section aria-labelledby={`result-${caseId}`} className="overflow-hidden rounded-[18px] border border-line bg-card">
      <div className={`px-5 py-4 ${tone.soft}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id={`result-${caseId}`} className="text-sm font-semibold text-ink-2">
            ผลวิเคราะห์ล่าสุด
          </h2>
          <span className="truncate font-mono text-xs tabular-nums text-ink-3">{caseId}</span>
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="flex items-baseline gap-1.5">
            <span className={`font-mono text-5xl font-semibold leading-none tabular-nums ${tone.text}`}>
              {formatNumber(clampPercent(result.conflictScore))}
            </span>
            <span className="font-mono text-sm text-ink-3">/100</span>
          </div>
          <div className="min-w-0 flex-1">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-0.5 text-sm font-semibold ${tone.text} ${tone.border}`}
            >
              <span aria-hidden="true" className={`size-2 rounded-full ${tone.dot}`} />
              <span className="sr-only">ระดับ</span>
              {meta.labelTh}
            </span>
            <p className={`mt-1 text-sm font-medium ${tone.text}`}>{meta.actionTh}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 px-5 py-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-xs font-medium text-ink-3">งบซ่อมผิวที่ประหยัดได้</dt>
            <dd className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-ink">
              {formatBaht(result.savingsEstimateTHB)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-3">โครงการทับซ้อน</dt>
            <dd className="mt-0.5 text-ink">
              <span className="font-mono text-2xl font-semibold tabular-nums">{formatNumber(conflicts.length)}</span>{" "}
              รายการ
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-3">ความมั่นใจการสกัดพิกัด</dt>
            <dd className="mt-0.5 text-ink">
              AI <span className="font-mono text-2xl font-semibold tabular-nums">{clampPercent(result.extractionConfidence)}</span>%
            </dd>
          </div>
        </dl>

        <div className="border-t border-line pt-4">
          <p className="text-lg font-semibold leading-snug text-ink">{roadDisplayName(location?.canonicalRoadId ?? null)}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
            <MapPin size={14} aria-hidden="true" className="shrink-0 text-ink-3" />
            {location?.soiRange ? <span>{location.soiRange}</span> : <span className="text-ink-3">ไม่ระบุช่วงซอย</span>}
            <span aria-hidden="true" className="text-ink-3">·</span>
            <span>{ROAD_SIDE_TH[location?.roadSide ?? "UNKNOWN"] ?? ROAD_SIDE_TH.UNKNOWN}</span>
          </p>
          <p className="mt-1 flex items-center gap-2 text-sm text-ink-2">
            <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${group ? AGENCY_DOT_CLASS[group] : "bg-ink-3"}`} />
            <span className="min-w-0">ผู้ยื่น: {agencyName}</span>
          </p>
        </div>

        {flags.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {flags.map(({ Icon, text }) => (
              <li
                key={text}
                className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-card px-2.5 py-1 text-xs font-semibold text-ink-2"
              >
                <Icon size={14} aria-hidden="true" className="shrink-0" />
                {text}
              </li>
            ))}
          </ul>
        ) : null}

        {clarify && result.clarificationRequestText ? (
          <p className={`rounded-[10px] border px-3.5 py-3 text-sm leading-relaxed ${tone.badge}`}>
            {result.clarificationRequestText}
          </p>
        ) : null}

        <button
          type="button"
          onClick={onOpen}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-ink px-5 font-semibold text-white transition-colors duration-200 hover:bg-ink-2"
        >
          ดูบนแผนที่
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
