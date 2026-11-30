"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type MapLayerMouseEvent, type PaddingOptions } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import { MapPinOff, Minus, Plus } from "lucide-react";
import type { AgencyGroup, ConflictLevel } from "@/types/contract";
import { LEVEL_META } from "@/components/uiLabels";
import {
  ATTRIBUTION,
  BKK_BOUNDS,
  CASE_LINE,
  CASE_SRC,
  CONFLICT_SRC,
  buildStyle,
} from "./mapStyle";
import { bboxOf, type LngLat } from "./caseGeometry";

/** One case as drawn on the map. Geometry comes from static reference data. */
export interface MapCase {
  caseId: string;
  level: ConflictLevel;
  /** 1-based number shared with the case strip */
  number: number;
  shortRoad: string;
  line: LngLat[];
  marker: LngLat;
  conflicts: { projectId: string; agencyGroup: AgencyGroup | null; line: LngLat[] }[];
}

export interface BangkokRoadMapProps {
  cases: MapCase[];
  selectedId: string | null;
  onSelect: (caseId: string) => void;
  /** Screen area covered by floating panels; the map treats the rest as its viewport. */
  padding: PaddingOptions;
  /** Changes when the colour palette changes so line colours are re-read from CSS. */
  paletteKey: string;
  /** Increment to fit all of Bangkok again. */
  fitAllToken: number;
  /** Increment to fly to the selected case again. */
  zoomToken: number;
}

/** How far (px) the map may be dragged past the province edge, beyond the panels. */
const DRAG_SLACK_PX = 280;
const TILES_PATH = "/tiles/bangkok.pmtiles";

let protocolAdded = false;

type GeoFC = GeoJSON.FeatureCollection;
type MapState = "loading" | "ready" | "failed";

const LEVEL_VAR: Record<ConflictLevel, string> = {
  CRITICAL: "--critical",
  HIGH: "--high",
  NORMAL: "--normal",
  NEEDS_CLARIFICATION: "--clarify",
};
const AGENCY_VAR: Record<AgencyGroup, string> = {
  BMA_PUBLIC_WORKS: "--agency-bma",
  BMA_DRAINAGE: "--agency-bma",
  BMA_DISTRICT_OFFICE: "--agency-bma",
  MEA: "--agency-mea",
  MWA: "--agency-mwa",
  TELECOM: "--agency-telecom",
  MRTA: "--agency-mrta",
  PTT: "--agency-ptt",
  HIGHWAYS_GROUP: "--agency-highways",
  OTHER: "--ink-3",
};

function cssVar(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

async function fetchJson(url: string): Promise<GeoFC | null> {
  try {
    const res = await fetch(url);
    return res.ok ? ((await res.json()) as GeoFC) : null;
  } catch {
    return null;
  }
}

async function tilesAvailable(): Promise<boolean> {
  try {
    const res = await fetch(TILES_PATH, { headers: { Range: "bytes=0-15" } });
    return res.ok;
  } catch {
    return false;
  }
}

/** Bangkok grown by (panel padding + slack) on each side, in degrees at the current zoom. */
function dragLimit(map: maplibregl.Map): [LngLat, LngLat] {
  const k = 360 / (512 * 2 ** map.getZoom());
  const p = map.getPadding();
  const [left, right, top, bottom] = [p.left ?? 0, p.right ?? 0, p.top ?? 0, p.bottom ?? 0];
  const [[w, s], [e, n]] = BKK_BOUNDS;
  return [
    [w - (left + DRAG_SLACK_PX) * k, s - (bottom + DRAG_SLACK_PX) * k],
    [e + (right + DRAG_SLACK_PX) * k, n + (top + DRAG_SLACK_PX) * k],
  ];
}

function buildMarkerElement(): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  const num = document.createElement("span");
  num.className = "map-pill-num";
  const label = document.createElement("span");
  label.className = "map-pill-label";
  el.append(num, label);
  return el;
}

export default function BangkokRoadMap({
  cases,
  selectedId,
  onSelect,
  padding,
  paletteKey,
  fitAllToken,
  zoomToken,
}: BangkokRoadMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef(new Map<string, maplibregl.Marker>());
  const onSelectRef = useRef(onSelect);
  const casesRef = useRef(cases);
  const [state, setState] = useState<MapState>("loading");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
    casesRef.current = cases;
  });

  // Create the map once
  useEffect(() => {
    let cancelled = false;
    let map: maplibregl.Map | null = null;
    const markers = markersRef.current;

    (async () => {
      if (!protocolAdded) {
        maplibregl.addProtocol("pmtiles", new Protocol().tile);
        protocolAdded = true;
      }
      const [hasTiles, mask, outline, districts, labels] = await Promise.all([
        tilesAvailable(),
        fetchJson("/data/bkk-outline-mask.geojson"),
        fetchJson("/data/bkk-outline.geojson"),
        fetchJson("/data/bkk-districts.geojson"),
        fetchJson("/data/bkk-district-labels.geojson"),
      ]);
      if (cancelled || !containerRef.current) return;

      try {
        map = new maplibregl.Map({
          container: containerRef.current,
          style: buildStyle(hasTiles ? `${window.location.origin}${TILES_PATH}` : null),
          bounds: BKK_BOUNDS,
          minZoom: 9,
          maxZoom: 18,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          renderWorldCopies: false,
        });
      } catch {
        setState("failed");
        return;
      }
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      mapRef.current = map;

      if (!hasTiles) setNotice("ไม่พบไฟล์แผนที่พื้นฐาน แสดงเฉพาะขอบเขตเขตและเส้นเคส");
      else if (!outline || !districts) setNotice("โหลดขอบเขต 50 เขตไม่สำเร็จ");

      map.on("load", () => {
        if (cancelled || !map) return;
        const set = (id: string, data: GeoFC | null) => {
          if (data) (map!.getSource(id) as GeoJSONSource | undefined)?.setData(data);
        };
        set("mask", mask);
        set("boundary", outline);
        set("districts", districts);
        set("district-labels", labels);
        setState("ready");
      });

      // Drag limit follows the zoom: lifted while zooming, recomputed when the camera settles
      map.on("zoomstart", () => map?.setMaxBounds(null));
      map.on("moveend", () => {
        if (map) map.setMaxBounds(dragLimit(map));
      });

      map.on("click", CASE_LINE, (event: MapLayerMouseEvent) => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === "string") onSelectRef.current(id);
      });
      map.on("mouseenter", CASE_LINE, () => {
        if (map) map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", CASE_LINE, () => {
        if (map) map.getCanvas().style.cursor = "";
      });
    })();

    return () => {
      cancelled = true;
      for (const marker of markers.values()) marker.remove();
      markers.clear();
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  // Panel padding
  useEffect(() => {
    const map = mapRef.current;
    if (state !== "ready" || !map) return;
    map.setPadding(padding);
    map.setMaxBounds(dragLimit(map));
  }, [state, padding]);

  // Fit Bangkok (first load and the "whole city" button)
  useEffect(() => {
    const map = mapRef.current;
    if (state !== "ready" || !map) return;
    map.setMaxBounds(null);
    map.fitBounds(BKK_BOUNDS, { padding: 8, duration: fitAllToken === 0 ? 0 : 600 });
  }, [state, fitAllToken]);

  // Case lines, conflicting projects and markers
  useEffect(() => {
    const map = mapRef.current;
    if (state !== "ready" || !map) return;

    const caseFeatures: GeoJSON.Feature[] = [];
    const conflictFeatures: GeoJSON.Feature[] = [];
    for (const c of cases) {
      const selected = c.caseId === selectedId;
      const dim = selectedId !== null && !selected;
      if (c.line.length >= 2) {
        caseFeatures.push({
          type: "Feature",
          properties: {
            id: c.caseId,
            c: cssVar(LEVEL_VAR[c.level], "#6B7280"),
            w: selected ? 12 : 8,
            o: selected ? 1 : dim ? 0.45 : 0.75,
            sort: selected ? 2 : 1,
          },
          geometry: { type: "LineString", coordinates: c.line },
        });
      }
      for (const p of c.conflicts) {
        if (p.line.length < 2) continue;
        conflictFeatures.push({
          type: "Feature",
          properties: {
            id: c.caseId,
            c: p.agencyGroup ? cssVar(AGENCY_VAR[p.agencyGroup], "#9CA3AF") : "#9CA3AF",
            dashed: p.agencyGroup === "PTT",
            o: dim ? 0.35 : 1,
          },
          geometry: { type: "LineString", coordinates: p.line },
        });
      }
    }
    (map.getSource(CASE_SRC) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: caseFeatures });
    (map.getSource(CONFLICT_SRC) as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: conflictFeatures,
    });

    const markers = markersRef.current;
    const keep = new Set(cases.map((c) => c.caseId));
    for (const [id, marker] of markers) {
      if (!keep.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }
    for (const c of cases) {
      let marker = markers.get(c.caseId);
      if (!marker) {
        const el = buildMarkerElement();
        el.addEventListener("click", (event) => {
          event.stopPropagation();
          onSelectRef.current(c.caseId);
        });
        marker = new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -6] }).setLngLat(c.marker).addTo(map);
        markers.set(c.caseId, marker);
      } else {
        marker.setLngLat(c.marker);
      }
      const el = marker.getElement() as HTMLButtonElement;
      const selected = c.caseId === selectedId;
      el.className = `map-pill${selected ? " is-selected" : ""}`;
      el.style.zIndex = selected ? "3" : "1";
      el.setAttribute("aria-label", `เคส ${c.number} ${c.shortRoad} ระดับ${LEVEL_META[c.level].labelTh}`);
      el.setAttribute("aria-pressed", String(selected));
      const [num, label] = el.children as unknown as [HTMLSpanElement, HTMLSpanElement];
      num.textContent = String(c.number);
      num.style.backgroundColor = selected ? "#FFFFFF" : cssVar(LEVEL_VAR[c.level], "#6B7280");
      // HIGH and NEEDS_CLARIFICATION are light (orange/yellow, yellow/cyan): dark number on top
      const lightDot = c.level === "HIGH" || c.level === "NEEDS_CLARIFICATION";
      num.style.color = selected || lightDot ? "#111827" : "#FFFFFF";
      label.textContent = c.shortRoad;
    }
  }, [state, cases, selectedId, paletteKey]);

  // Fly to the selected case
  useEffect(() => {
    const map = mapRef.current;
    if (state !== "ready" || !map || !selectedId) return;
    const c = casesRef.current.find((item) => item.caseId === selectedId);
    if (!c) return;
    const box = bboxOf([c.line, ...c.conflicts.map((p) => p.line), [c.marker]]);
    if (!box) return;
    map.setMaxBounds(null);
    map.fitBounds(box, { padding: 40, maxZoom: 15, duration: 700 });
  }, [state, selectedId, zoomToken]);

  return (
    <div className="absolute inset-0 overflow-hidden bg-stage">
      <div
        ref={containerRef}
        role="region"
        aria-label="แผนที่กรุงเทพมหานคร แสดงจุดขุดที่ AI ตรวจพบ"
        className="h-full w-full"
      />

      {state === "failed" ? (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div role="status" className="flex max-w-sm items-start gap-3 rounded-[14px] border border-line bg-card p-4 text-ink-2 shadow-float">
            <MapPinOff size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
            <p className="text-sm leading-relaxed">
              แสดงแผนที่ไม่ได้ในเบราว์เซอร์นี้ (ต้องเปิด WebGL) รายการเคสและรายละเอียดยังใช้งานได้ตามปกติ
            </p>
          </div>
        </div>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="absolute bottom-14 left-1/2 z-[2] -translate-x-1/2 rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-3 shadow-float"
        >
          {notice}
        </p>
      ) : null}

      {state === "ready" ? (
        <div className="absolute bottom-8 right-4 z-[2] flex flex-col overflow-hidden rounded-[12px] border border-line bg-card shadow-float">
          <button
            type="button"
            aria-label="ซูมเข้า"
            onClick={() => mapRef.current?.zoomIn()}
            className="grid size-10 place-items-center text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
          <span aria-hidden="true" className="mx-2 h-px bg-line" />
          <button
            type="button"
            aria-label="ซูมออก"
            onClick={() => mapRef.current?.zoomOut()}
            className="grid size-10 place-items-center text-ink-2 transition-colors duration-200 hover:bg-hover hover:text-ink"
          >
            <Minus size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <p className="pointer-events-none absolute bottom-1.5 right-4 z-[2] rounded-[6px] bg-card/85 px-1.5 text-[0.68rem] text-ink-3">
        {ATTRIBUTION}
      </p>
    </div>
  );
}
