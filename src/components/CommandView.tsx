"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import dynamic from "next/dynamic";
import type { PaddingOptions } from "maplibre-gl";
import { RefreshCw, TriangleAlert } from "lucide-react";
import type { AgencyGroup, ConflictLevel } from "@/types/contract";
import { AGENCY_GROUPS, LEVEL_ORDER } from "@/components/uiLabels";
import { CityIntro } from "@/components/map/CityIntro";
import { RenderBoundary } from "@/components/shell/RenderBoundary";
import { CaseStrip } from "@/components/command/CaseStrip";
import { DetailCard } from "@/components/command/DetailCard";
import { FilterDialog } from "@/components/command/FilterDialog";
import { DashboardDialog } from "@/components/command/DashboardDialog";
import { Toolbar } from "@/components/command/Toolbar";
import {
  NO_FILTERS,
  activeFilterCount,
  applyFilters,
  buildCommandCases,
  toMapCases,
  type CaseEntry,
  type CaseFilters,
} from "@/components/command/caseModel";

const BangkokRoadMap = dynamic(() => import("@/components/map/BangkokRoadMap"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-stage" aria-hidden="true" />,
});

export type CaseListState = "loading" | "ready" | "unavailable";

export interface CommandViewProps {
  entries: readonly CaseEntry[];
  listState: CaseListState;
  listWarning: string | null;
  selectedId: string | null;
  onSelect: (caseId: string | null) => void;
  onRetryCase: (caseId: string) => void;
  onReloadList: () => void;
  query: string;
  onClearQuery: () => void;
  paletteKey: string;
  onNewDocument: () => void;
}

const DESKTOP_QUERY = "(min-width: 820px)";
const MOBILE_PADDING: PaddingOptions = { top: 16, right: 16, bottom: 16, left: 16 };

function samePadding(a: PaddingOptions, b: PaddingOptions): boolean {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;
}

/**
 * View 2: full-bleed Bangkok map with floating panels 16px from every edge (desktop);
 * map on top and panels stacked below it on mobile.
 */
export function CommandView({
  entries,
  listState,
  listWarning,
  selectedId,
  onSelect,
  onRetryCase,
  onReloadList,
  query,
  onClearQuery,
  paletteKey,
  onNewDocument,
}: CommandViewProps) {
  const [filters, setFilters] = useState<CaseFilters>(NO_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const fitAllToken = 0;
  const [zoomToken, setZoomToken] = useState(0);
  const [padding, setPadding] = useState<PaddingOptions>(MOBILE_PADDING);

  const rootRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  const allCases = useMemo(() => buildCommandCases(entries), [entries]);
  const visible = useMemo(() => applyFilters(allCases, filters, query), [allCases, filters, query]);
  const mapCases = useMemo(() => toMapCases(visible), [visible]);
  const pending = useMemo(() => entries.filter((e) => e.status !== "ready"), [entries]);
  const selected = allCases.find((c) => c.caseId === selectedId) ?? null;
  const detailOpen = selected !== null;

  const levelCounts = useMemo(() => {
    const counts = Object.fromEntries(LEVEL_ORDER.map((l) => [l, 0])) as Record<ConflictLevel, number>;
    for (const c of allCases) counts[c.result.conflictLevel] += 1;
    return counts;
  }, [allCases]);
  const agencyCounts = useMemo(() => {
    const counts = Object.fromEntries(AGENCY_GROUPS.map((g) => [g, 0])) as Record<AgencyGroup, number>;
    for (const c of allCases) {
      const group = c.result.agencyGroup;
      if (group && group in counts) counts[group] += 1;
    }
    return counts;
  }, [allCases]);

  // Map padding = the area the floating panels cover (desktop only)
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const media = window.matchMedia(DESKTOP_QUERY);
    function measure() {
      if (!root) return;
      if (!media.matches) {
        setPadding((p) => (samePadding(p, MOBILE_PADDING) ? p : MOBILE_PADDING));
        return;
      }
      const r = root.getBoundingClientRect();
      if (r.width === 0) return; // hidden behind the Intake view
      const toolbar = toolbarRef.current?.getBoundingClientRect();
      const left = leftRef.current?.getBoundingClientRect();
      const strip = stripRef.current?.getBoundingClientRect();
      const next: PaddingOptions = {
        top: toolbar ? Math.round(toolbar.bottom - r.top + 12) : 16,
        bottom: strip ? Math.round(r.bottom - strip.top + 12) : 16,
        left: detailOpen && left ? Math.round(left.right - r.left + 24) : 16,
        right: 84,
      };
      setPadding((p) => (samePadding(p, next) ? p : next));
    }
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of [root, toolbarRef.current, leftRef.current, stripRef.current]) if (el) observer.observe(el);
    media.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", measure);
    };
  }, [detailOpen]);

  // Drop a selection that no longer exists (e.g. after a reload)
  useEffect(() => {
    if (selectedId && entries.length > 0 && !entries.some((e) => e.caseId === selectedId)) onSelect(null);
  }, [entries, selectedId, onSelect]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || !detailOpen) return;
    if ((event.target as Element).closest("dialog")) return;
    onSelect(null);
  }

  const filterCount = activeFilterCount(filters);
  const emptyKind =
    listState !== "ready" || pending.length > 0
      ? null
      : allCases.length === 0
        ? "none"
        : visible.length === 0
          ? "filtered"
          : null;

  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      className="relative flex flex-col gap-4 p-4 desk:absolute desk:inset-0 desk:block desk:overflow-hidden desk:p-0"
    >
      <h1 className="sr-only">ศูนย์บัญชาการตรวจสอบจุดขุดซ้ำซ้อน</h1>

      <div className="relative h-[420px] overflow-hidden rounded-[18px] border border-line desk:absolute desk:inset-0 desk:h-auto desk:rounded-none desk:border-0">
        <BangkokRoadMap
          cases={mapCases}
          selectedId={selectedId}
          onSelect={(id) => onSelect(id)}
          padding={padding}
          paletteKey={paletteKey}
          fitAllToken={fitAllToken}
          zoomToken={zoomToken}
        />
        <CityIntro padding={padding} />
      </div>

      <div
        ref={leftRef}
        className="z-10 flex flex-col gap-4 desk:pointer-events-none desk:absolute desk:bottom-4 desk:left-4 desk:top-4 desk:w-[28rem] [&>*]:pointer-events-auto"
      >
        <div ref={toolbarRef} className="flex flex-col gap-2">
          <Toolbar
            filterCount={filterCount}
            onOpenFilters={() => setFilterOpen(true)}
            onOpenDashboard={() => setDashboardOpen(true)}
          />
          {listWarning ? (
            <p className="flex w-max max-w-full items-start gap-2 rounded-[10px] border border-clarify bg-clarify-bg px-3 py-2 text-xs text-clarify-fg">
              <TriangleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
              {listWarning}
            </p>
          ) : null}
        </div>
        {selected ? (
          <RenderBoundary key={selected.caseId} onBack={() => onSelect(null)} backLabel="ปิดเคสนี้">
            <DetailCard item={selected} onClose={() => onSelect(null)} onZoom={() => setZoomToken((t) => t + 1)} />
          </RenderBoundary>
        ) : null}
      </div>

      <div
        ref={stripRef}
        className={`z-10 desk:absolute desk:bottom-4 desk:right-[76px] ${detailOpen ? "desk:left-[30rem]" : "desk:left-4"}`}
      >
        {listState === "unavailable" ? (
          <div role="alert" className="flex w-max max-w-full flex-col gap-2 rounded-[14px] border border-line bg-card px-4 py-3 shadow-float">
            <p className="text-sm text-ink-2">ยังโหลดรายการเคสไม่ได้ ระบบบันทึกเคสอาจยังไม่พร้อม</p>
            <button
              type="button"
              onClick={onReloadList}
              className="inline-flex h-9 w-max items-center gap-1.5 rounded-[10px] border border-line-strong px-3 text-sm font-semibold text-ink transition-colors duration-200 hover:bg-hover"
            >
              <RefreshCw size={15} aria-hidden="true" />
              ลองโหลดอีกครั้ง
            </button>
          </div>
        ) : (
          <CaseStrip
            cases={visible}
            pending={pending}
            selectedId={selectedId}
            onSelect={(id) => onSelect(id)}
            onRetry={onRetryCase}
            emptyKind={emptyKind}
            listLoading={listState === "loading"}
            onNewDocument={onNewDocument}
            onClearFilters={() => {
              setFilters(NO_FILTERS);
              onClearQuery();
            }}
          />
        )}
      </div>

      <DashboardDialog
        open={dashboardOpen}
        onClose={() => setDashboardOpen(false)}
        cases={allCases}
        levelCounts={levelCounts}
        agencyCounts={agencyCounts}
      />

      <FilterDialog
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        levelCounts={levelCounts}
        agencyCounts={agencyCounts}
      />
    </div>
  );
}
