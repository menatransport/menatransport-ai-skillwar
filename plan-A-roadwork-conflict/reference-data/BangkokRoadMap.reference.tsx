"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import corridorsData from "@/data/bkk-road-corridors.json";
import districtsData from "@/data/bkk-50-districts.json";
import type { CaseRecord, UrgencyLevel } from "@/types/contract";

interface LandmarkPoint {
  km: number;
  lat: number;
  lng: number;
  name: string;
}

interface CorridorEntry {
  canonicalRoadId: string;
  roadNameStandard: string;
  districts: string[];
  landmarksKm: LandmarkPoint[];
  osmCenterline?: [number, number, number][];
  existingAndPlannedWorks: Array<{
    projectId: string;
    agency: string;
    title: string;
    kmStart: number;
    kmEnd: number;
    roadSide: string;
    status: string;
    warrantyExpiresMonth?: string;
  }>;
}

const URGENCY_COLOR: Record<UrgencyLevel, string> = {
  CRITICAL: "#dc2626",
  HIGH: "#f59e0b",
  NORMAL: "#16a34a",
  NEEDS_CLARIFICATION: "#eab308",
};

function sliceExactRoadCurve(
  corridor: CorridorEntry,
  kmStart: number | null | undefined,
  kmEnd: number | null | undefined,
  perpendicularMeters = 0
): [number, number][] {
  const rawLine: [number, number, number][] =
    corridor.osmCenterline && corridor.osmCenterline.length >= 2
      ? corridor.osmCenterline
      : corridor.landmarksKm.map((lm) => [lm.lat, lm.lng, lm.km]);

  if (rawLine.length < 2) return [];

  const minKm = rawLine[0][2];
  const maxKm = rawLine[rawLine.length - 1][2];
  const start = kmStart != null ? Math.max(minKm, Math.min(maxKm, kmStart)) : minKm;
  const end = kmEnd != null ? Math.max(start, Math.min(maxKm, kmEnd)) : maxKm;

  function interpolateAtKm(targetKm: number): [number, number] {
    if (targetKm <= rawLine[0][2]) return [rawLine[0][0], rawLine[0][1]];
    const last = rawLine[rawLine.length - 1];
    if (targetKm >= last[2]) return [last[0], last[1]];

    for (let i = 0; i < rawLine.length - 1; i++) {
      const a = rawLine[i];
      const b = rawLine[i + 1];
      if (targetKm >= a[2] && targetKm <= b[2]) {
        const span = b[2] - a[2];
        const t = span === 0 ? 0 : (targetKm - a[2]) / span;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
    }
    return [rawLine[0][0], rawLine[0][1]];
  }

  const basePts: [number, number][] = [interpolateAtKm(start)];
  for (const pt of rawLine) {
    if (pt[2] > start && pt[2] < end) {
      basePts.push([pt[0], pt[1]]);
    }
  }
  if (end > start) {
    basePts.push(interpolateAtKm(end));
  }

  if (perpendicularMeters === 0 || basePts.length < 2) {
    return basePts;
  }

  const degPerMeter = 0.000009;
  const cosLat = Math.cos((13.75 * Math.PI) / 180);

  return basePts.map((pt, idx) => {
    const prev = basePts[Math.max(0, idx - 1)];
    const next = basePts[Math.min(basePts.length - 1, idx + 1)];
    const dLat = next[0] - prev[0];
    const dLng = (next[1] - prev[1]) * cosLat;
    const len = Math.hypot(dLat, dLng) || 1;
    const normLat = (dLng / len) * perpendicularMeters * degPerMeter;
    const normLng = ((-dLat / len) * perpendicularMeters * degPerMeter) / cosLat;
    return [pt[0] + normLat, pt[1] + normLng];
  });
}

export interface BangkokRoadMapProps {
  cases: CaseRecord[];
  focusedCase?: CaseRecord | null;
  heightClass?: string;
}

export default function BangkokRoadMap({
  cases,
  focusedCase,
  heightClass = "h-[400px]",
}: BangkokRoadMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [showBaseWarranty, setShowBaseWarranty] = useState(true);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.785, 100.575],
      zoom: 11,
      zoomControl: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      opacity: 0.9,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const corridors = (corridorsData.corridors || []) as unknown as CorridorEntry[];

    if (showBaseWarranty) {
      for (const corr of corridors) {
        for (const work of corr.existingAndPlannedWorks || []) {
          const isWarranty = work.status === "COMPLETED_UNDER_WARRANTY";
          const pts = sliceExactRoadCurve(corr, work.kmStart, work.kmEnd, 0);
          if (pts.length >= 2) {
            L.polyline(pts, {
              color: isWarranty ? "#1d4ed8" : "#475569",
              weight: isWarranty ? 6 : 5,
              opacity: 0.85,
              dashArray: isWarranty ? "10, 7" : "5, 7",
            })
              .bindPopup(
                `<b>${corr.roadNameStandard}</b><br/>${work.agency}: ${work.title}`
              )
              .addTo(group);
          }
        }
      }
    }

    const allCasesToDraw = focusedCase
      ? [...cases.filter((c) => c.id !== focusedCase.id), focusedCase]
      : cases;

    let focusBounds: L.LatLngBounds | null = null;

    for (const item of allCasesToDraw) {
      const color = URGENCY_COLOR[item.urgencyLevel] || "#dc2626";
      const rd = item.roadworkDetails;
      const matchedCorridor = corridors.find(
        (c) =>
          c.canonicalRoadId === rd?.canonicalRoadId ||
          (rd?.roadNameStandard && c.roadNameStandard === rd.roadNameStandard)
      );

      const perpendicularMeters =
        rd?.roadSide === "ODD_SOI_SIDE" || rd?.roadSide === "INBOUND"
          ? 15
          : rd?.roadSide === "EVEN_SOI_SIDE" || rd?.roadSide === "OUTBOUND"
          ? -15
          : 0;

      if (matchedCorridor) {
        const pts = sliceExactRoadCurve(
          matchedCorridor,
          rd?.estimatedKmStart,
          rd?.estimatedKmEnd,
          perpendicularMeters
        );
        if (pts.length >= 2) {
          L.polyline(pts, { color, weight: 14, opacity: 0.3 }).addTo(group);
          const mainLine = L.polyline(pts, { color, weight: 7, opacity: 0.98 })
            .bindPopup(
              `<b>${item.urgencyLevel}</b><br/>${item.title}<br/>${item.locationSummary}`
            )
            .addTo(group);

          if (focusedCase?.id === item.id) {
            focusBounds = mainLine.getBounds();
            mainLine.openPopup();
          }
          continue;
        }
      }

      const distMatch = districtsData.districts.find((d) => item.district?.includes(d.nameTH));
      if (distMatch) {
        const marker = L.circleMarker([distMatch.lat, distMatch.lng], {
          radius: 11,
          color: "#ffffff",
          weight: 3,
          fillColor: color,
          fillOpacity: 0.95,
        })
          .bindPopup(`<b>${item.urgencyLevel}</b><br/>${item.title}`)
          .addTo(group);

        if (focusedCase?.id === item.id) {
          map.flyTo([distMatch.lat, distMatch.lng], 14, { duration: 0.9 });
          marker.openPopup();
        }
      }
    }

    map.stop();
    if (focusBounds && focusBounds.isValid()) {
      map.flyToBounds(focusBounds.pad(0.45), { maxZoom: 16, duration: 0.9 });
    }
  }, [cases, focusedCase, showBaseWarranty]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs">
        <span className="font-semibold text-slate-700">
          แผนที่โครงข่ายถนน กทม. (สีแดง=ซ้อนทับ/ชนประกัน, สีส้ม=คนละฝั่งถนน, เส้นประน้ำเงิน=ถนนค้ำประกัน กทม.)
        </span>
        <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={showBaseWarranty}
            onChange={(e) => setShowBaseWarranty(e.target.checked)}
          />
          แสดงชั้นถนนค้ำประกัน กทม.
        </label>
      </div>
      <div ref={containerRef} className={`w-full ${heightClass}`} />
    </div>
  );
}
