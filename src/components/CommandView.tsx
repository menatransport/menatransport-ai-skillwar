"use client";

import React, { useState } from "react";
import type { AnalysisResult, PipelineTraceRecord } from "@/types/contract";
import { OrderLetter } from "./OrderLetter";

interface CommandViewProps {
  caseId: string;
  result: AnalysisResult;
  pipelineTrace: PipelineTraceRecord[];
  onNewAnalysis: () => void;
}

const LEVEL_STYLES = {
  CRITICAL: {
    bg: "bg-rose-500/10 border-rose-500/60 text-rose-300",
    badge: "bg-rose-600 text-white shadow-rose-900/50",
    title: "CRITICAL (วิกฤต - สั่งระงับ / ต้องขุดร่วมกัน)",
    desc: "พบการขุดทับซ้อนแนวถนน หรือกระทบถนนในระยะค้ำประกันสัญญาของ กทม.",
    indicator: "🔴",
  },
  HIGH: {
    bg: "bg-amber-500/10 border-amber-500/60 text-amber-300",
    badge: "bg-amber-500 text-slate-950 font-black shadow-amber-900/50",
    title: "HIGH (ความขัดแย้งสูง - เสี่ยงคอขวดจราจร)",
    desc: "มีการขุดสองฝั่งถนนพร้อมกัน หรืออยู่ในช่วงเวลาทับซ้อน ต้องเหลื่อมเวลาการทำงาน",
    indicator: "🟠",
  },
  NORMAL: {
    bg: "bg-emerald-500/10 border-emerald-500/60 text-emerald-300",
    badge: "bg-emerald-600 text-white shadow-emerald-900/50",
    title: "NORMAL (ปกติ - ดำเนินการได้ตามระเบียบ)",
    desc: "ไม่พบความขัดแย้งเชิงพื้นที่หรือเวลา สามารถดำเนินการขออนุญาตตามขั้นตอน",
    indicator: "🟢",
  },
  NEEDS_CLARIFICATION: {
    bg: "bg-yellow-500/10 border-yellow-500/60 text-yellow-300",
    badge: "bg-yellow-400 text-slate-950 font-black shadow-yellow-900/50",
    title: "NEEDS CLARIFICATION (ต้องการข้อมูลเพิ่มเติม)",
    desc: "เอกสารระบุพิกัดหรือจุดสังเกตคลุมเครือ ไม่สามารถระบุตำแหน่งบนหลัก กม. ได้แน่ชัด",
    indicator: "🟡",
  },
};

const ROAD_SIDE_TH: Record<string, string> = {
  ODD: "ฝั่งซอยเลขคี่ (ขาออก)",
  EVEN: "ฝั่งซอยเลขคู่ (ขาเข้า)",
  BOTH_SIDES: "ทั้งสองฝั่งถนน",
  CENTRAL: "เกาะกลาง / ร่องกลางถนน",
  UNKNOWN: "ไม่ระบุฝั่งชัดเจน",
};

export function CommandView({ caseId, result, pipelineTrace, onNewAnalysis }: CommandViewProps) {
  const [showTrace, setShowTrace] = useState(false);
  const levelInfo = LEVEL_STYLES[result.conflictLevel] ?? LEVEL_STYLES.NORMAL;

  const hasSavings = result.savingsEstimateTHB > 0;
  const isWarrantyViolation = result.conflicts.some((c) => c.isWarrantyViolation);

  return (
    <div className="space-y-6 text-slate-100">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-lg">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-400">รหัสเคส:</span>
            <span className="font-mono text-xs text-blue-400 bg-blue-950/60 px-2 py-0.5 rounded border border-blue-900">
              {caseId}
            </span>
          </div>
          <h2 className="text-xl font-black text-white mt-1">
            ผลการตรวจสอบและวิเคราะห์ข้อขัดแย้ง (Command View)
          </h2>
        </div>

        <button
          onClick={onNewAnalysis}
          type="button"
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-semibold transition-all border border-slate-700 shadow-sm cursor-pointer flex items-center gap-1.5"
        >
          <span>←</span> วิเคราะห์เอกสารใหม่
        </button>
      </div>

      {/* Hero Severity & Savings Banner */}
      <div className={`p-6 rounded-2xl border-2 shadow-2xl relative overflow-hidden ${levelInfo.bg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <span className={`px-4 py-1.5 rounded-full text-sm font-black uppercase tracking-wider shadow-lg ${levelInfo.badge}`}>
                {levelInfo.indicator} {result.conflictLevel}
              </span>
              <span className="text-sm font-mono text-slate-300">
                ระดับคะแนนความขัดแย้ง: <strong className="text-white text-base">{result.conflictScore}</strong> / 100
              </span>
            </div>
            <h3 className="text-2xl font-black text-white tracking-tight">
              {levelInfo.title}
            </h3>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              {levelInfo.desc}
            </p>
          </div>

          {/* Savings Highlight */}
          {hasSavings && (
            <div className="bg-emerald-950/80 border-2 border-emerald-500/60 rounded-xl p-5 text-right min-w-[280px] shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 block mb-1">
                💰 มูลค่าที่ประหยัดได้หากขุดร่วมกัน
              </span>
              <div className="text-3xl font-black text-emerald-300 font-mono tracking-tight">
                {result.savingsEstimateTHB.toLocaleString("th-TH")} <span className="text-base font-normal">บาท</span>
              </div>
              {result.savingsInputs && (
                <div className="text-[11px] text-emerald-200/80 mt-2 font-mono space-y-0.5 border-t border-emerald-500/30 pt-2">
                  <div>ทับซ้อน {result.savingsInputs.overlapMeters.toLocaleString()} ม. × กว้าง {result.savingsInputs.trenchWidthMeters} ม.</div>
                  <div>ค่าฟื้นฟูผิวทาง: {result.savingsInputs.costPerSqm.toLocaleString()} บ./ตร.ม. ({result.savingsInputs.surface})</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Warning Flags */}
        <div className="mt-4 pt-4 border-t border-slate-700/40 flex flex-wrap gap-2 text-xs">
          {isWarrantyViolation && (
            <span className="bg-rose-900/80 border border-rose-500 text-rose-100 px-3 py-1 rounded-md font-bold flex items-center gap-1.5 animate-pulse">
              ⚠️ ถนนยังอยู่ในระยะค้ำประกันสัญญา 2 ปีของ กทม. (ห้ามขุดเด็ดขาด)
            </span>
          )}
          {result.pttMarkingRequired && (
            <span className="bg-amber-900/80 border border-amber-500 text-amber-100 px-3 py-1 rounded-md font-bold flex items-center gap-1.5">
              ⚠️ แนวท่อก๊าซแรงดันสูง ปตท. (ต้องปฏิบัติตามมาตรฐานความปลอดภัยพิเศษ)
            </span>
          )}
          {result.jurisdictionAlert && (
            <span className="bg-blue-900/80 border border-blue-500 text-blue-100 px-3 py-1 rounded-md font-bold flex items-center gap-1.5">
              ℹ️ {result.jurisdictionAlert}
            </span>
          )}
        </div>
      </div>

      {/* Clarification Request Banner */}
      {result.clarificationRequestText && (
        <div className="bg-yellow-950/40 border-2 border-yellow-500/60 rounded-xl p-5 shadow-lg">
          <div className="flex items-center gap-2 text-yellow-300 font-bold mb-2">
            <span className="text-xl">⚠️</span> ข้อสังเกตและข้อมูลที่ต้องการเพิ่มเติม:
          </div>
          <p className="text-sm text-yellow-100 font-mono leading-relaxed whitespace-pre-wrap">
            {result.clarificationRequestText}
          </p>
        </div>
      )}

      {/* Key Location Facts & Demographics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Road & Landmarks */}
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs text-slate-400 block mb-1 uppercase tracking-wider font-semibold">
            พิกัดถนนและจุดสังเกต
          </span>
          <div className="text-lg font-bold text-white mb-2">
            {result.roadLocation.canonicalRoadId ?? "ไม่พบชื่อถนนในทะเบียน"}
          </div>
          <div className="text-xs text-slate-300 space-y-1 font-mono">
            <div>
              <span className="text-slate-500">ฝั่งถนน:</span>{" "}
              <strong className="text-slate-200">{ROAD_SIDE_TH[result.roadLocation.roadSide] ?? result.roadLocation.roadSide}</strong>
            </div>
            {result.roadLocation.soiRange && (
              <div>
                <span className="text-slate-500">ช่วงซอย:</span> {result.roadLocation.soiRange}
              </div>
            )}
            <div>
              <span className="text-slate-500">จุดสังเกต:</span> {result.roadLocation.landmarkStart ?? "-"} ถึง{" "}
              {result.roadLocation.landmarkEnd ?? "-"}
            </div>
            {result.planKmStart !== null && result.planKmStart !== undefined && (
              <div className="text-blue-400 pt-1 font-semibold">
                หลัก กม.: {result.planKmStart.toFixed(3)} – {result.planKmEnd?.toFixed(3)} กม.
              </div>
            )}
          </div>
        </div>

        {/* Agency Info */}
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs text-slate-400 block mb-1 uppercase tracking-wider font-semibold">
            หน่วยงานผู้ยื่นคำขอ
          </span>
          <div className="text-lg font-bold text-white mb-2">
            {result.agency || "ไม่ระบุชื่อหน่วยงาน"}
          </div>
          <div className="text-xs text-slate-300 space-y-1 font-mono">
            <div>
              <span className="text-slate-500">กลุ่มหน่วยงาน:</span>{" "}
              <span className="px-2 py-0.5 rounded bg-slate-800 text-blue-300 font-bold">
                {result.agencyGroup ?? "OTHER"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">ความมั่นใจ AI:</span> {result.extractionConfidence}%
            </div>
          </div>
        </div>

        {/* Conflicts Count */}
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col justify-between">
          <div>
            <span className="text-xs text-slate-400 block mb-1 uppercase tracking-wider font-semibold">
              รายการทับซ้อนที่พบ
            </span>
            <div className="text-3xl font-black text-white font-mono">
              {result.conflicts.length}{" "}
              <span className="text-base font-normal text-slate-400">โครงการ</span>
            </div>
          </div>
          <div className="text-xs text-slate-400 mt-2">
            {result.conflicts.length > 0 ? "มีโครงการอื่นในพิกัดเดียวกัน" : "ไม่พบโครงการอื่นในพิกัดนี้"}
          </div>
        </div>
      </div>

      {/* Conflicts Details Table */}
      {result.conflicts.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h4 className="font-bold text-base text-white flex items-center gap-2">
              <span>🔍</span> รายละเอียดโครงการที่ตรวจพบการทับซ้อน ({result.conflicts.length} รายการ)
            </h4>
          </div>

          <div className="space-y-3">
            {result.conflicts.map((conflict, i) => (
              <div
                key={i}
                className={`p-4 rounded-lg border text-sm transition-all ${
                  conflict.isWarrantyViolation
                    ? "bg-rose-950/30 border-rose-600/70"
                    : conflict.isDirectSpatialOverlap
                    ? "bg-amber-950/20 border-amber-600/50"
                    : "bg-slate-950 border-slate-800"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                      #{i + 1} โครงการ: {conflict.otherProjectId}
                    </span>
                    {conflict.otherAgency && (
                      <span className="text-xs text-blue-300 font-semibold">
                        ({conflict.otherAgency})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {conflict.isWarrantyViolation && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-600 text-white uppercase">
                        ถนนค้ำประกัน
                      </span>
                    )}
                    {conflict.isDirectSpatialOverlap ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500 text-slate-950 uppercase">
                        ทับซ้อนตรงแนว
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                        คนละฝั่ง
                      </span>
                    )}
                  </div>
                </div>

                {conflict.otherTitle && (
                  <div className="font-medium text-slate-200 mb-2">
                    {conflict.otherTitle}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono bg-slate-950/60 p-2.5 rounded border border-slate-800/80 mb-2">
                  <div>
                    <span className="text-slate-500 block">ระยะทับซ้อน</span>
                    <strong className="text-white">{conflict.overlapMeters.toLocaleString()} ม.</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">ช่วงห่างเวลา</span>
                    <strong className="text-white">
                      {conflict.gapMonths !== null ? `${conflict.gapMonths} เดือน` : "ไม่ระบุ"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">ตำแหน่งฝั่งถนน</span>
                    <strong className="text-white">{conflict.sideRelation ?? "ไม่ระบุ"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">ประเภทความขัดแย้ง</span>
                    <strong className="text-amber-400">
                      {conflict.isWarrantyViolation ? "ประกันสัญญา" : conflict.isDirectSpatialOverlap ? "ขุดทับแนว" : "คอขวด"}
                    </strong>
                  </div>
                </div>

                <div className="text-xs text-slate-300">
                  <span className="text-slate-500">กฎที่ใช้ตรวจสอบ:</span> {conflict.ruleApplied}
                </div>
                {conflict.bottleneckWarning && (
                  <div className="text-xs text-amber-300 mt-1 font-semibold">
                    ⚠️ {conflict.bottleneckWarning}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Joint Trenching Order Letter */}
      {result.jointTrenchingOrderText && (
        <OrderLetter
          letterText={result.jointTrenchingOrderText}
          roadName={result.roadLocation.canonicalRoadId}
          conflictCount={result.conflicts.length}
        />
      )}

      {/* Trace Accordion */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-md">
        <button
          onClick={() => setShowTrace(!showTrace)}
          type="button"
          className="w-full p-4 text-left flex items-center justify-between text-xs font-mono text-slate-400 hover:text-slate-200 transition-colors"
        >
          <span>📋 บันทึกการทำงานระบบ (Pipeline Trace Records - {pipelineTrace.length} ขั้นตอน)</span>
          <span>{showTrace ? "▲ ซ่อน" : "▼ ดูบันทึกการทำงาน"}</span>
        </button>

        {showTrace && (
          <div className="p-4 pt-0 border-t border-slate-800 space-y-2 text-xs font-mono">
            {pipelineTrace.map((t, idx) => (
              <div key={idx} className="p-2 bg-slate-950 rounded border border-slate-800/80 flex items-start justify-between gap-3">
                <div>
                  <span className="text-blue-400 font-bold">[{t.stage}]</span>{" "}
                  <span className="text-slate-200">{t.message ?? "-"}</span>
                </div>
                <div className="text-right whitespace-nowrap text-slate-400">
                  <span className="text-emerald-400">{t.durationMs} ms</span> | {t.status}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
