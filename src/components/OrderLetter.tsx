"use client";

import React, { useState } from "react";

interface OrderLetterProps {
  letterText?: string;
  roadName?: string | null;
  conflictCount?: number;
}

export function OrderLetter({ letterText, roadName, conflictCount }: OrderLetterProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  if (!letterText) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(letterText);
      setCopied(true);
      setCopyError(false);
      setTimeout(() => setCopied(false), 3000);
    } catch (err) {
      console.warn("Clipboard copy failed, using fallback selection:", err);
      setCopyError(true);
    }
  };

  return (
    <div className="bg-amber-950/20 border-2 border-amber-600/40 rounded-xl p-5 shadow-lg relative overflow-hidden">
      {/* Decorative Stamp */}
      <div className="absolute top-3 right-4 transform rotate-6 pointer-events-none opacity-20 border-2 border-red-500 text-red-500 px-3 py-1 font-black text-xs uppercase tracking-widest rounded">
        ร่างคำสั่งราชการ
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 border-b border-amber-600/20 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-xl">📜</span>
          <div>
            <h4 className="text-base font-bold text-amber-200">
              ร่างคำสั่งบูรณาการขุดร่วมกัน (Joint Trenching Order)
            </h4>
            <p className="text-xs text-amber-400/80">
              {roadName ? `สำหรับพื้นที่ ${roadName}` : "หนังสือราชการประสานงานสาธารณูปโภค"}{" "}
              {conflictCount !== undefined && `(พบการทับซ้อน ${conflictCount} รายการ)`}
            </p>
          </div>
        </div>

        <button
          onClick={handleCopy}
          type="button"
          className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-xs transition-all shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95"
        >
          {copied ? (
            <>
              <span>✓</span> คัดลอกร่างหนังสือแล้ว
            </>
          ) : (
            <>
              <span>📋</span> คัดลอกข้อความนำไปใช้
            </>
          )}
        </button>
      </div>

      {copyError && (
        <div className="mb-3 p-2 bg-rose-950/40 border border-rose-500/50 rounded text-xs text-rose-300">
          เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ กรุณาลากคลุมดำข้อความด้านล่างแล้วกด Ctrl+C / Cmd+C
        </div>
      )}

      <div className="bg-slate-950 border border-amber-900/40 rounded-lg p-4 font-mono text-xs sm:text-sm text-amber-100/90 whitespace-pre-wrap leading-relaxed max-h-[360px] overflow-y-auto selection:bg-amber-500 selection:text-black">
        {letterText}
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-amber-400/70">
        <span>* ร่างโดยระบบอัตโนมัติ ต้องผ่านการตรวจสอบโดยนายช่างโยธาผู้มีอำนาจก่อนลงนามทุกครั้ง</span>
        <span className="font-mono">สำนักการโยธา กรุงเทพมหานคร</span>
      </div>
    </div>
  );
}
