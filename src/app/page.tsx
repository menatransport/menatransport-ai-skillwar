"use client";

import React, { useState, useEffect } from "react";
import type {
  AnalyzeApiResponse,
  AnalysisResult,
  PipelineTraceRecord,
  SupportedMimeType,
  CaseSummary,
  HealthResponse,
} from "@/types/contract";
import { IntakeForm } from "@/components/IntakeForm";
import { StageTracker } from "@/components/StageTracker";
import { CommandView } from "@/components/CommandView";

export default function Home() {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notRelevantAlert, setNotRelevantAlert] = useState<string | null>(null);

  // Analysis result state
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [pipelineTrace, setPipelineTrace] = useState<PipelineTraceRecord[]>([]);

  // Health and case history state
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [casesList, setCasesList] = useState<CaseSummary[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);

  // Fetch health on mount
  useEffect(() => {
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthResponse | null) => {
        if (data) setHealth(data);
      })
      .catch((err) => console.warn("Failed to fetch health status:", err));
  }, []);

  // Fetch case history when drawer opens
  const fetchCases = async () => {
    setLoadingCases(true);
    try {
      const res = await fetch("/api/cases");
      if (res.ok) {
        const data = await res.json();
        setCasesList(data.cases || []);
      }
    } catch (err) {
      console.warn("Failed to fetch cases list:", err);
    } finally {
      setLoadingCases(false);
    }
  };

  const handleOpenHistory = () => {
    setHistoryOpen(true);
    fetchCases();
  };

  const handleSelectCase = async (caseId: string) => {
    try {
      const res = await fetch(`/api/cases/${caseId}`);
      if (res.ok) {
        const data = await res.json();
        setActiveCaseId(data.caseId);
        setAnalysisResult(data.result);
        setPipelineTrace(data.pipelineTrace || []);
        setNotRelevantAlert(null);
        setErrorMessage("");
        setHistoryOpen(false);
      }
    } catch (err) {
      console.error("Failed to load case detail:", err);
    }
  };

  const handleAnalyze = async (input: {
    text?: string;
    file?: { mimeType: SupportedMimeType; base64: string };
  }) => {
    setIsAnalyzing(true);
    setErrorMessage("");
    setNotRelevantAlert(null);
    setPipelineTrace([]);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.message || "เกิดข้อผิดพลาดในการวิเคราะห์เอกสาร");
        if (data.pipelineTrace) {
          setPipelineTrace(data.pipelineTrace);
        }
        return;
      }

      const response = data as AnalyzeApiResponse;
      setPipelineTrace(response.pipelineTrace || []);

      if (!response.result.isRelevant) {
        setNotRelevantAlert(
          response.result.notRelevantMessage ||
            "เอกสารนี้ไม่ได้มีเนื้อหาเกี่ยวกับการขออนุญาตขุดเจาะหรือก่อสร้างถนนในกรุงเทพมหานคร ระบบจึงปฏิเสธการวิเคราะห์เพื่อป้องกันความคลาดเคลื่อน"
        );
        setActiveCaseId(null);
        setAnalysisResult(null);
      } else {
        setActiveCaseId(response.caseId);
        setAnalysisResult(response.result);
      }
    } catch (err) {
      console.error("Network error during analysis:", err);
      setErrorMessage("ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์วิเคราะห์ได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleNewAnalysis = () => {
    setActiveCaseId(null);
    setAnalysisResult(null);
    setPipelineTrace([]);
    setErrorMessage("");
    setNotRelevantAlert(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-blue-600 selection:text-white pb-20">
      {/* Top Header Navigation */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-xl shadow-lg shadow-blue-500/20">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black tracking-tight text-white">
                  BKK Roadwork & Utility Conflict X-Ray
                </h1>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  กทม. MVP
                </span>
              </div>
              <p className="text-xs text-slate-400">
                ระบบวิเคราะห์และบูรณาการแผนงานขุดเจาะถนน กรุงเทพมหานคร (AI Skill Wars 2026)
              </p>
            </div>
          </div>

          {/* Right Badges & Case History Button */}
          <div className="flex items-center gap-2.5">
            {health && (
              <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health.ocr.status === "ready" ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                  ></span>
                  OCR: {health.ocr.status === "ready" ? "พร้อม" : "Multimodal"}
                </span>
                <span className="text-slate-600">|</span>
                <span className="text-slate-300">
                  AI: <span className="text-blue-400 font-semibold">{health.ai.provider}</span>
                </span>
              </div>
            )}

            <button
              onClick={handleOpenHistory}
              type="button"
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <span>📂</span> ประวัติเคส
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Irrelevant Alert Banner */}
        {notRelevantAlert && (
          <div className="p-4 bg-amber-950/40 border-2 border-amber-500/60 rounded-2xl flex items-start gap-3 text-amber-200 shadow-xl">
            <span className="text-2xl">🚫</span>
            <div>
              <h4 className="font-bold text-sm text-amber-100">เอกสารถูกปฏิเสธโดย Relevance Guard</h4>
              <p className="text-xs text-amber-300/90 mt-1 leading-relaxed font-mono">
                {notRelevantAlert}
              </p>
            </div>
          </div>
        )}

        {/* Stage Tracker Header */}
        <StageTracker trace={pipelineTrace} isAnalyzing={isAnalyzing} />

        {/* Toggle between Intake View and Command View */}
        {analysisResult && activeCaseId ? (
          <CommandView
            caseId={activeCaseId}
            result={analysisResult}
            pipelineTrace={pipelineTrace}
            onNewAnalysis={handleNewAnalysis}
          />
        ) : (
          <IntakeForm
            onSubmit={handleAnalyze}
            isAnalyzing={isAnalyzing}
            errorMessage={errorMessage}
          />
        )}
      </main>

      {/* Case History Slide-Over Drawer */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm transition-opacity">
          <div className="w-full max-w-md bg-slate-900 border-l border-slate-800 h-full p-6 flex flex-col justify-between shadow-2xl overflow-hidden">
            <div>
              <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-xl">📂</span>
                  <h3 className="font-bold text-base text-white">ประวัติเคสที่บันทึกไว้</h3>
                </div>
                <button
                  onClick={() => setHistoryOpen(false)}
                  className="text-slate-400 hover:text-white p-1 rounded-lg text-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {loadingCases ? (
                <div className="text-center py-12 text-slate-500 text-xs font-mono">
                  กำลังโหลดข้อมูลเคส...
                </div>
              ) : casesList.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-xs font-mono">
                  ยังไม่มีประวัติเคสที่บันทึก
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[calc(100vh-160px)] overflow-y-auto pr-1">
                  {casesList.map((c) => (
                    <button
                      key={c.caseId}
                      onClick={() => handleSelectCase(c.caseId)}
                      type="button"
                      className="w-full text-left p-3.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-blue-500/60 transition-all cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-mono text-slate-400 group-hover:text-blue-300">
                          {c.caseId.slice(0, 18)}...
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                            c.conflictLevel === "CRITICAL"
                              ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                              : c.conflictLevel === "HIGH"
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                              : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          }`}
                        >
                          {c.conflictLevel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {new Date(c.createdAt).toLocaleString("th-TH")}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-800 text-center">
              <span className="text-[11px] text-slate-500 font-mono">
                ข้อมูลบันทึกใน local runtime-cases.json
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
