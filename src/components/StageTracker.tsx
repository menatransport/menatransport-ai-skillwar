"use client";

import React from "react";
import type { PipelineTraceRecord, StageName, StageStatus } from "@/types/contract";

interface StageTrackerProps {
  trace: PipelineTraceRecord[];
  isAnalyzing: boolean;
  activeStage?: StageName;
}

const STAGE_LABELS: Record<StageName, { title: string; subtitle: string; icon: string }> = {
  extractAndNormalizePlan: {
    title: "1. สกัดข้อความและระบุพิกัด",
    subtitle: "OCR ภาษาไทย + แปลงเลขไทย + กรองเอกสาร",
    icon: "📄",
  },
  retrieveCorridorAndProjects: {
    title: "2. ดึงข้อมูลอ้างอิง กทม.",
    subtitle: "Landmarks กม., ทะเบียนถนน 50 เขต, โครงการเดิม",
    icon: "🗺️",
  },
  analyzeConflictAndSynthesizeOrder: {
    title: "3. วิเคราะห์การทับซ้อนและประหยัดงบ",
    subtitle: "คำนวณระยะทับซ้อน + สูตรเงินคืน + สิทธิค้ำประกัน",
    icon: "⚙️",
  },
  applyPostProcessGuardrails: {
    title: "4. ระบบความปลอดภัยและกฎหมาย",
    subtitle: "PDPA Masking + ตรวจสอบคะแนน + ตรวจร่างคำสั่ง",
    icon: "🛡️",
  },
};

const STAGE_ORDER: StageName[] = [
  "extractAndNormalizePlan",
  "retrieveCorridorAndProjects",
  "analyzeConflictAndSynthesizeOrder",
  "applyPostProcessGuardrails",
];

export function StageTracker({ trace, isAnalyzing }: StageTrackerProps) {
  const traceMap = new Map<StageName, PipelineTraceRecord>(trace.map((t) => [t.stage, t]));

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl text-white">
      <div className="flex items-center justify-between mb-4 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
          <h3 className="text-sm font-semibold tracking-wider uppercase text-slate-300">
            ขั้นตอนการประมวลผล (4-Stage AI Pipeline)
          </h3>
        </div>
        {isAnalyzing && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/40 font-mono animate-pulse">
            กำลังประมวลผล...
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {STAGE_ORDER.map((stageKey, idx) => {
          const info = STAGE_LABELS[stageKey];
          const rec = traceMap.get(stageKey);
          let status: StageStatus = rec?.status ?? "waiting";
          if (isAnalyzing && !rec) {
            // First pending stage during analysis
            const prevStage = STAGE_ORDER[idx - 1];
            const prevDone = !prevStage || traceMap.get(prevStage)?.status === "completed";
            if (prevDone) status = "running";
          }

          let borderColor = "border-slate-800 bg-slate-950/60";
          let badgeColor = "bg-slate-800 text-slate-400";
          let statusText = "รอประมวลผล";

          if (status === "running") {
            borderColor = "border-blue-500/60 bg-blue-950/30 ring-1 ring-blue-500/40 animate-pulse";
            badgeColor = "bg-blue-500 text-white";
            statusText = "กำลังทำงาน";
          } else if (status === "completed") {
            borderColor = "border-emerald-500/40 bg-emerald-950/20";
            badgeColor = "bg-emerald-500 text-slate-950 font-bold";
            statusText = `สำเร็จ (${rec?.durationMs ?? 0} ms)`;
          } else if (status === "failed") {
            borderColor = "border-rose-500/50 bg-rose-950/20";
            badgeColor = "bg-rose-500 text-white font-bold";
            statusText = "เกิดข้อผิดพลาด";
          } else if (status === "skipped") {
            borderColor = "border-slate-800/60 bg-slate-950/30 opacity-60";
            badgeColor = "bg-slate-800 text-slate-500";
            statusText = "ข้าม";
          }

          return (
            <div
              key={stageKey}
              className={`rounded-lg p-3.5 border transition-all duration-300 flex flex-col justify-between ${borderColor}`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xl">{info.icon}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-mono ${badgeColor}`}>
                    {statusText}
                  </span>
                </div>
                <div className="font-medium text-slate-100 text-xs sm:text-sm leading-snug">
                  {info.title}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {info.subtitle}
                </div>
              </div>

              {rec?.message && (
                <div className="mt-2.5 pt-2 border-t border-slate-800/80 text-[10px] text-slate-300 font-mono line-clamp-2">
                  {rec.message}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
