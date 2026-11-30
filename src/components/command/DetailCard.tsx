"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  ClipboardCopy,
  Crosshair,
  FilePenLine,
  Flame,
  Landmark,
  MapPin,
  ShieldAlert,
  TrafficCone,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ConflictEntry } from "@/types/contract";
import { OrderLetter } from "@/components/OrderLetter";
import { StageTracker } from "@/components/StageTracker";
import { Dialog } from "@/components/shell/Dialog";
import { getProject } from "@/components/map/caseGeometry";
import {
  AGENCY_DOT_CLASS,
  AGENCY_GROUP_TH,
  BMA_REFERENCE_COSTS,
  LEVEL_META,
  ROAD_SIDE_TH,
  TONE_CLASSES,
  formatBaht,
  formatNumber,
  formatThaiDateTime,
  isWarrantyConflict,
  type Tone,
} from "@/components/uiLabels";
import type { CommandCase } from "./caseModel";

export interface DetailCardProps {
  item: CommandCase;
  onClose: () => void;
  onZoom: () => void;
}

const decimal = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 1 });
const SECTION = "border-t border-[var(--ground)] px-5 py-4";
const SUMMARY =
  "flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden";

function nonBlank(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function clampPercent(n: number): number {
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
}

function Alert({ tone, icon: Icon, title, children }: { tone: Tone; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className={`flex gap-2.5 rounded-[12px] border px-3.5 py-3 text-sm ${TONE_CLASSES[tone].badge}`}>
      <Icon size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0 break-words leading-relaxed">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}

function Fold({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className={`group ${SECTION} py-2`} open={defaultOpen}>
      <summary className={SUMMARY}>
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-ink-3 transition-transform duration-200 group-open:rotate-90" />
        {title}
      </summary>
      <div className="pb-2 pt-1">{children}</div>
    </details>
  );
}

function ConflictRow({ entry }: { entry: ConflictEntry }) {
  const project = getProject(entry.otherProjectId);
  const warranty = isWarrantyConflict(entry);
  const bottleneck = nonBlank(entry.bottleneckWarning);
  return (
    <li className={`flex flex-col gap-2 rounded-[12px] border p-3 ${warranty ? "border-critical bg-critical-bg" : "border-line"}`}>
      <div className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className={`mt-1.5 size-2.5 shrink-0 rounded-full ${project?.agencyGroup ? AGENCY_DOT_CLASS[project.agencyGroup] : "bg-ink-3"}`}
        />
        <div className="min-w-0 flex-1">
          <p className="break-all font-mono text-xs font-semibold text-ink">{entry.otherProjectId}</p>
          {project ? <p className="mt-0.5 line-clamp-2 text-sm text-ink-2">{project.title}</p> : null}
        </div>
      </div>
      {warranty ? (
        <p className="inline-flex w-max items-center gap-1.5 rounded-full border border-critical bg-card px-2.5 py-0.5 text-xs font-semibold text-critical-fg">
          <ShieldAlert size={14} aria-hidden="true" />
          ผ่าถนนในระยะค้ำประกันสัญญา
        </p>
      ) : null}
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink-2">
        <span>
          ทับซ้อน <span className="font-mono font-semibold tabular-nums text-ink">{formatNumber(entry.overlapMeters)}</span> ม.
        </span>
        <span>
          {entry.gapMonths === null ? (
            "ไม่ทราบระยะห่างเวลา"
          ) : (
            <>
              ห่างกัน <span className="font-mono font-semibold tabular-nums text-ink">{decimal.format(entry.gapMonths)}</span> เดือน
            </>
          )}
        </span>
        <span className={entry.isDirectSpatialOverlap ? "font-semibold text-ink" : ""}>
          {entry.isDirectSpatialOverlap ? "ทับแนวหลุมขุดโดยตรง" : "ไม่ทับแนวหลุมโดยตรง"}
        </span>
      </p>
      <p className="break-words text-xs leading-relaxed text-ink-3">กฎที่ใช้: {entry.ruleApplied}</p>
      {bottleneck ? (
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-high-fg">
          <TrafficCone size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          {bottleneck}
        </p>
      ) : null}
    </li>
  );
}

function formatExtensionValue(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Case detail over the map. Every value comes from the stored CaseRecord. */
export function DetailCard({ item, onClose, onZoom }: DetailCardProps) {
  const { result, record } = item;
  const meta = LEVEL_META[result.conflictLevel];
  const tone = TONE_CLASSES[meta.tone];
  const loc = result.roadLocation;
  const conflicts = [...(Array.isArray(result.conflicts) ? result.conflicts : [])].sort(
    (a, b) => Number(isWarrantyConflict(b)) - Number(isWarrantyConflict(a)) || b.overlapMeters - a.overlapMeters,
  );
  const orderText = nonBlank(result.jointTrenchingOrderText);
  const clarify = result.conflictLevel === "NEEDS_CLARIFICATION";
  const clarifyText = nonBlank(result.clarificationRequestText);
  const extensions = result.extensions && typeof result.extensions === "object" ? Object.entries(result.extensions) : [];
  const sourceText = nonBlank(record.planText);
  const group = result.agencyGroup;
  const agencyName = (group ? AGENCY_GROUP_TH[group] : null) ?? nonBlank(result.agency) ?? "ไม่ระบุหน่วยงาน";

  const [orderOpen, setOrderOpen] = useState(false);
  const [copied, setCopied] = useState<"idle" | "ok" | "failed">("idle");
  const closeRef = useRef<HTMLButtonElement>(null);

  // A newly opened case starts at the top with its close button focused
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, [item.caseId]);

  async function copyClarification() {
    if (!clarifyText) return;
    try {
      await navigator.clipboard.writeText(clarifyText);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  const extracted: [string, string][] = [
    ["ถนน", item.roadName],
    ["ช่วงซอย", nonBlank(loc?.soiRange) ?? "ไม่ระบุ"],
    ["จุดเริ่มต้น", nonBlank(loc?.landmarkStart) ?? "ไม่ระบุ"],
    ["จุดสิ้นสุด", nonBlank(loc?.landmarkEnd) ?? "ไม่ระบุ"],
    ["ฝั่งถนน", ROAD_SIDE_TH[loc?.roadSide ?? "UNKNOWN"] ?? ROAD_SIDE_TH.UNKNOWN],
    ["หน่วยงาน", nonBlank(result.agency) ?? agencyName],
    ["ความมั่นใจ", `${clampPercent(result.extractionConfidence)}%`],
  ];

  return (
    <article
      aria-labelledby={`detail-${item.caseId}`}
      className="flex min-h-0 flex-[0_1_auto] flex-col overflow-hidden rounded-[18px] border border-line bg-card shadow-lift"
    >
      <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto">
        <header className={`px-5 pb-4 pt-3.5 ${tone.soft}`}>
          <div className="flex items-center gap-2">
            <span className={`grid size-7 place-items-center rounded-full font-mono text-sm font-semibold ${tone.onDot} ${tone.dot}`}>
              {item.number}
            </span>
            <span className={`font-bold ${tone.text}`}>{meta.labelTh}</span>
            <span className="font-mono text-sm tabular-nums text-ink-2">AI {clampPercent(result.extractionConfidence)}%</span>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="ปิดรายละเอียดเคส"
              className="ml-auto grid size-9 place-items-center rounded-[10px] text-ink-2 transition-colors duration-200 hover:bg-card/70 hover:text-ink"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <h2 id={`detail-${item.caseId}`} className="mt-2 text-[1.45rem] font-bold leading-snug text-ink">
            {item.roadName}
          </h2>
          <p className="text-[0.9rem] text-ink-2">
            {nonBlank(loc?.soiRange) ?? "ไม่ระบุช่วงซอย"} · {ROAD_SIDE_TH[loc?.roadSide ?? "UNKNOWN"] ?? ROAD_SIDE_TH.UNKNOWN}
          </p>
          {item.corridor ? (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-2">
              <MapPin size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
              <span>แนวถนนผ่านเขต {item.corridor.districts.join(" · ")}</span>
            </p>
          ) : (
            <p className="mt-1 text-sm text-ink-3">ไม่มีแนวถนนอ้างอิงบนแผนที่</p>
          )}
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-card px-2.5 py-0.5 text-xs font-semibold text-ink-2">
            <span aria-hidden="true" className={`size-2 rounded-full ${group ? AGENCY_DOT_CLASS[group] : "bg-ink-3"}`} />
            {agencyName}
          </p>
        </header>

        <dl className="grid grid-cols-2 gap-4 px-5 py-4">
          <div>
            <dt className="text-xs font-medium text-ink-3">คะแนนความรุนแรง</dt>
            <dd className="mt-0.5">
              <span className={`font-mono text-[2rem] font-semibold leading-none tabular-nums ${tone.text}`}>
                {formatNumber(result.conflictScore)}
              </span>
              <span className="font-mono text-sm text-ink-3">/100</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-3">งบซ่อมผิวที่ประหยัดได้</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">{formatBaht(result.savingsEstimateTHB)}</dd>
          </div>
          <p className={`col-span-2 -mt-1 text-sm font-medium ${tone.text}`}>{meta.actionTh}</p>
        </dl>

        {result.pttMarkingRequired || nonBlank(result.jurisdictionAlert) || clarify ? (
          <div className={`${SECTION} flex flex-col gap-2`}>
            {result.pttMarkingRequired ? (
              <Alert tone="critical" icon={Flame} title="เขตท่อก๊าซแรงดันสูง ปตท.">
                <p>ต้องให้วิศวกร ปตท. ร่วมชี้แนวท่อก่อนขุดทุกครั้ง</p>
              </Alert>
            ) : null}
            {nonBlank(result.jurisdictionAlert) ? (
              <Alert tone="high" icon={Landmark} title="เขตทางข้ามหน่วยงาน">
                <p>{result.jurisdictionAlert}</p>
              </Alert>
            ) : null}
            {clarify ? (
              <Alert tone="clarify" icon={MapPin} title="ขอผังกิโลเมตร / จุดสังเกตเพิ่ม">
                <p>{clarifyText ?? "เอกสารยังไม่ระบุช่วงซอยหรือจุดสังเกตชัดเจน"}</p>
                <p className="mt-1 font-medium">ระบบไม่สั่งระงับงานอัตโนมัติเมื่อพิกัดไม่ชัดเจน</p>
              </Alert>
            ) : null}
          </div>
        ) : null}

        <section className={SECTION} aria-labelledby={`conflicts-${item.caseId}`}>
          <h3 id={`conflicts-${item.caseId}`} className="text-sm font-semibold text-ink">
            โครงการที่ทับซ้อน · <span className="font-mono tabular-nums">{formatNumber(conflicts.length)}</span>
          </h3>
          {conflicts.length === 0 ? (
            <p className="mt-2 text-sm text-ink-3">ไม่พบโครงการทับซ้อนในช่วงกิโลเมตรและฝั่งถนนเดียวกัน</p>
          ) : (
            <ul className="mt-2.5 flex flex-col gap-2">
              {conflicts.map((entry, i) => (
                <ConflictRow key={`${entry.otherProjectId}-${i}`} entry={entry} />
              ))}
            </ul>
          )}
        </section>

        {extensions.length > 0 ? (
          <section className={SECTION} aria-label="ผลตามเงื่อนไขพิเศษหน้างาน">
            <h3 className="text-sm font-semibold text-ink">ผลตามเงื่อนไขพิเศษหน้างาน</h3>
            <dl className="mt-2 text-sm">
              {extensions.map(([key, value]) => (
                <div key={key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-3 border-t border-line py-1.5 first:border-t-0">
                  <dt className="break-all font-mono text-xs text-ink-3">{key}</dt>
                  <dd className="whitespace-pre-wrap break-words text-ink">{formatExtensionValue(value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        <Fold title="ข้อมูลที่ AI สกัดจากเอกสาร">
          <table className="w-full text-sm">
            <tbody>
              {extracted.map(([k, v]) => (
                <tr key={k} className="border-t border-line first:border-t-0">
                  <th scope="row" className="w-28 py-1.5 pr-3 text-start align-top font-normal text-ink-3">
                    {k}
                  </th>
                  <td className="break-words py-1.5 text-ink">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Fold>

        <Fold title="วิธีประเมินงบที่ประหยัดได้">
          <p className="text-sm leading-relaxed text-ink-2">
            (ระยะทับซ้อน ม. × กว้างแนวขุด {decimal.format(BMA_REFERENCE_COSTS.averageTrenchWidthM)} ม. × ราคาซ่อมผิวต่อ ตร.ม.) +
            ค่าเปิดหน้าดินซ้ำที่ลดลง
          </p>
          <p className="mt-1.5 font-mono text-xs tabular-nums text-ink-3">
            แอสฟัลต์ {formatNumber(BMA_REFERENCE_COSTS.asphaltPerSqm)} · ค.ส.ล. {formatNumber(BMA_REFERENCE_COSTS.concretePerSqm)} บาท/ตร.ม. ·
            จัดการจราจร {formatNumber(BMA_REFERENCE_COSTS.trafficManagementPerProjectKm)} บาท/โครงการ-กม.
          </p>
        </Fold>

        <Fold title="บันทึกการทำงาน AI 4 ด่าน">
          <StageTracker trace={record.pipelineTrace} running={false} compact />
        </Fold>

        {sourceText ? (
          <Fold title="เอกสารต้นฉบับที่ส่งตรวจ">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-2">{sourceText}</p>
          </Fold>
        ) : null}

        <p className={`${SECTION} font-mono text-[0.7rem] text-ink-3`}>
          {item.caseId} · {formatThaiDateTime(item.createdAt)}
        </p>
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-card px-4 py-3">
        {orderText ? (
          <button
            type="button"
            onClick={() => setOrderOpen(true)}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] bg-ink px-4 font-semibold text-white transition-colors duration-200 hover:bg-ink-2"
          >
            <FilePenLine size={18} aria-hidden="true" />
            ร่างหนังสือสั่งยุบรวมแผนขุด
          </button>
        ) : clarify && clarifyText ? (
          <button
            type="button"
            onClick={() => void copyClarification()}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] bg-ink px-4 font-semibold text-white transition-colors duration-200 hover:bg-ink-2"
          >
            {copied === "ok" ? <Check size={18} aria-hidden="true" /> : <ClipboardCopy size={18} aria-hidden="true" />}
            {copied === "ok" ? "คัดลอกคำขอแล้ว" : "คัดลอกคำขอผังกิโลเมตร"}
          </button>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-ink-3">
            {result.conflictLevel === "NORMAL" ? "ระดับปกติ ไม่ต้องออกหนังสือสั่งยุบรวม" : "ระบบไม่ได้ส่งร่างหนังสือกลับมาสำหรับเคสนี้"}
          </p>
        )}
        {item.line.length >= 2 ? (
          <button
            type="button"
            onClick={onZoom}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors duration-200 hover:bg-hover"
          >
            <Crosshair size={17} aria-hidden="true" />
            ซูมไปที่เคส
          </button>
        ) : null}
        <p role="status" className="w-full text-xs text-clarify-fg empty:hidden">
          {copied === "failed" ? "คัดลอกอัตโนมัติไม่สำเร็จ กรุณาเลือกข้อความในกล่องสีเหลืองแล้วกด Ctrl+C" : ""}
        </p>
      </footer>

      {orderText ? (
        <Dialog open={orderOpen} onClose={() => setOrderOpen(false)} title="ร่างหนังสือสั่งยุบรวมแผนขุด (Joint Trenching Order)" widthClass="desk:max-w-[52rem]">
          <OrderLetter text={orderText} initiallyOpen />
        </Dialog>
      ) : null}
    </article>
  );
}
