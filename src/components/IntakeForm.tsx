"use client";

import React, { useState } from "react";
import type { SupportedMimeType } from "@/types/contract";

interface IntakeFormProps {
  onSubmit: (input: { text?: string; file?: { mimeType: SupportedMimeType; base64: string } }) => void;
  isAnalyzing: boolean;
  errorMessage?: string;
}

const DEMO_CASES = [
  {
    id: "case1",
    label: "เคสที่ 1: พระราม 9 ทับซ้อนตรงแนว (🔴 CRITICAL)",
    desc: "ประปา MWA วางท่อชนแนวค้ำประกัน & ไฟฟ้า MEA 700 ม. ประหยัดงบหลักล้าน",
    text: `ประกาศการประปานครหลวง เรื่อง แผนงานขุดวางท่อประปาจ่ายน้ำใหม่ ประจำปีงบประมาณ ๒๕๗๐
หน่วยงานผู้รับผิดชอบ: การประปานครหลวง (กปน.) เขตพื้นที่กรุงเทพกลาง
พื้นที่ดำเนินการ: บริเวณริมผิวจราจร ถ.พระรามเก้า ฝั่งขาออก (มุ่งหน้าศรีนครินทร์) เริ่มตั้งแต่บริเวณหน้าวัดพระราม ๙ กาญจนาภิเษก ย้อนไปจนถึงบริเวณแยกผังเมือง พื้นที่เขตห้วยขวาง กรุงเทพมหานคร
รายละเอียดเนื้องาน: ขุดเปิดผิวจราจรแอสฟัลต์เพื่อวางท่อประปาเหล็กเหนียวขนาดเส้นผ่านศูนย์กลาง ๔๐๐ มิลลิเมตร ความลึก ๑.๕๐ เมตร ระยะทางประมาณ ๗๐๐ เมตร พร้อมคืนผิวจราจรชั่วคราว
กำหนดระยะเวลาดำเนินการ: เริ่มเดือนกุมภาพันธ์ ๒๕๗๐ ถึง เดือนเมษายน ๒๕๗๐
วงเงินงบประมาณโครงการ: ๙,๔๕๐,๐๐๐ บาท
ผู้ประสานงานโครงการ: นายสมชาย ใจดี โทร. 081-234-5678`,
  },
  {
    id: "case2",
    label: "เคสที่ 2: สุขุมวิท ขุดคนละฝั่งถนน (🟠 HIGH/NORMAL)",
    desc: "ขุดซ่อมท่อระบายน้ำฝั่งซอยคู่ ไม่กระทบทางเท้าใหม่ฝั่งซอยคี่ เตือนจราจร",
    text: `บันทึกข้อความ ขออนุญาตขุดซ่อมบ่อพักท่อระบายน้ำริมทางเท้า
หน่วยงาน: กองระบบท่อระบายน้ำ ร่วมกับสำนักงานเขตคลองเตย
สถานที่ดำเนินการ: ถนนสุขุมวิท ฝั่งขาเข้า (ฝั่งซอยเลขคู่) เริ่มตั้งแต่หน้าปากซอยสุขุมวิท 24 (ใกล้สถานีรถไฟฟ้าพร้อมพงษ์) ถึงบริเวณหน้าปากซอยสุขุมวิท 18 พื้นที่ต่อเนื่องเขตคลองเตย
เนื้องาน: ซ่อมแซมฝาบ่อพักและเชื่อมท่อระบายน้ำริมทางเท้า
ระยะเวลาดำเนินการ: มีนาคม 2570 - เมษายน 2570
งบประมาณ: 1,850,000 บาท`,
  },
  {
    id: "case3",
    label: "เคสที่ 3: พิกัดคลุมเครือ (🟡 NEEDS CLARIFICATION)",
    desc: "ไม่ระบุพิกัดชัดเจน ระบบร้องขอเอกสารเพิ่มเติม ไม่เดามั่ว",
    text: `แจ้งแผนงานสำรวจและซ่อมบำรุงสายสื่อสารประจำปี ๒๕๗๐
หน่วยงาน: บริษัท โทรคมนาคมจำกัด
พื้นที่ดำเนินการ: ดำเนินการตามแนวถนนสายหลักและซอยย่อยทั่วไปในพื้นที่เขตลาดพร้าวและเขตวังทองหลาง กรุงเทพมหานคร
ระยะเวลา: ตลอดไตรมาสที่ ๒ ปี ๒๕๗๐`,
  },
];

export function IntakeForm({ onSubmit, isAnalyzing, errorMessage }: IntakeFormProps) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ name: string; mimeType: SupportedMimeType; base64: string } | null>(null);
  const [clientError, setClientError] = useState("");

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    setClientError("");
    if (!selected) {
      setFile(null);
      return;
    }

    if (selected.size > 10 * 1024 * 1024) {
      setClientError("ขนาดไฟล์ใหญ่เกินกำหนด (จำกัดไม่เกิน 10 MB)");
      e.target.value = "";
      return;
    }

    const validMimes: SupportedMimeType[] = [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/webp",
    ];

    if (!validMimes.includes(selected.type as SupportedMimeType)) {
      setClientError("ชนิดไฟล์ไม่รองรับ กรุณาเลือกไฟล์ PDF, PNG, JPEG หรือ WebP");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result.startsWith("data:") ? result.slice(result.indexOf(",") + 1) : result;
      setFile({
        name: selected.name,
        mimeType: selected.type as SupportedMimeType,
        base64,
      });
    };
    reader.readAsDataURL(selected);
  };

  const handleApplyDemo = (demoText: string) => {
    setText(demoText);
    setClientError("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setClientError("");

    if (!text.trim() && !file) {
      setClientError("กรุณาวางข้อความประกาศ หรืออัปโหลดไฟล์เอกสาร (PDF/รูปภาพ) ก่อนเริ่มวิเคราะห์");
      return;
    }

    onSubmit({
      text: text.trim() || undefined,
      file: file ? { mimeType: file.mimeType, base64: file.base64 } : undefined,
    });
  };

  const handleClear = () => {
    setText("");
    setFile(null);
    setClientError("");
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
      {/* Demo Shortcut Buttons */}
      <div>
        <div className="flex items-center gap-2 mb-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-400">
            ⚡ เลือกเคสตัวอย่างสำหรับทดสอบสด (Live Demo Buttons):
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {DEMO_CASES.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={isAnalyzing}
              onClick={() => handleApplyDemo(c.text)}
              className="text-left p-3 rounded-xl bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 transition-all cursor-pointer group disabled:opacity-50"
            >
              <div className="text-xs font-bold text-slate-200 group-hover:text-blue-300">
                {c.label}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                {c.desc}
              </div>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Textarea */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
            1. วางข้อความหนังสือขออนุญาต / รายละเอียดแผนงานขุดเจาะ
          </label>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setClientError("");
            }}
            placeholder="เช่น ประกาศการประปานครหลวง เรื่อง แผนงานวางท่อประปา บริเวณถนนพระราม 9 หน้าวัดพระราม ๙..."
            rows={7}
            disabled={isAnalyzing}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-4 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono leading-relaxed resize-y"
          />
        </div>

        {/* File Upload Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              2. หรืออัปโหลดไฟล์เอกสาร (PDF, PNG, JPEG, WebP ไม่เกิน 10 MB)
            </label>
            <input
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              disabled={isAnalyzing}
              className="block w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-800 file:text-blue-400 hover:file:bg-slate-700 cursor-pointer"
            />
          </div>

          {/* Upload Status / Selected File */}
          <div className="flex items-center justify-between bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 text-xs">
            {file ? (
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="text-emerald-400 font-bold">✓ เลือกไฟล์:</span>
                  <span className="text-slate-200 truncate font-mono">{file.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="text-rose-400 hover:text-rose-300 ml-2 font-bold cursor-pointer"
                >
                  ✕ ยกเลิก
                </button>
              </div>
            ) : (
              <span className="text-slate-500 italic">ยังไม่ได้เลือกไฟล์ (สามารถวางเฉพาะข้อความด้านบนได้)</span>
            )}
          </div>
        </div>

        {/* Error Alerts */}
        {(clientError || errorMessage) && (
          <div className="p-3 bg-rose-950/50 border border-rose-500/60 rounded-xl text-rose-300 text-xs flex items-center gap-2 font-medium">
            <span>⚠️</span> {clientError || errorMessage}
          </div>
        )}

        {/* Form Actions */}
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={handleClear}
            disabled={isAnalyzing || (!text && !file)}
            className="text-xs text-slate-400 hover:text-slate-200 disabled:opacity-40 cursor-pointer"
          >
            ล้างข้อมูลทั้งหมด
          </button>

          <button
            type="submit"
            disabled={isAnalyzing || (!text.trim() && !file)}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-sm transition-all shadow-lg shadow-blue-900/40 flex items-center gap-2 cursor-pointer disabled:opacity-50 active:scale-95"
          >
            {isAnalyzing ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                กำลังประมวลผล 4 ขั้นตอน...
              </>
            ) : (
              <>
                <span>🚀</span> เริ่มวิเคราะห์การขุดทับซ้อน (Analyze Plan)
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
