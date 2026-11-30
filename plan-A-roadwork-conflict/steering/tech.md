---
inclusion: always
---
# Technical Architecture & Anti-Crash Guardrails (4-Hour Hackathon Rules)

## 1. Tech Stack & Runtime
- **Framework**: Next.js (App Router) + TypeScript + Tailwind CSS + `lucide-react`
- **Execution**: รันบน `http://localhost:3000` (รองรับ Live Demo ต่อสาย HDMI บนเวทีตลอด 10 นาทีโดยไม่พึ่งพาการ Deploy ซับซ้อน)
- **AI Provider Adapter (`src/lib/ai/client.ts`)**:
  - ออกแบบฟังก์ชันเรียก LLM/Multimodal AI ให้สลับ Provider ผ่าน `.env.local` ได้ทันที (รองรับทั้ง Amazon Bedrock `ConverseCommand` และ Gemini / OpenAI / Anthropic SDK)
  - รองรับทั้งการส่ง Text และ Image/PDF Page (Multimodal) เพื่ออ่านเอกสารราชการไทยได้โดยสระและตารางไม่เพี้ยน
- **Database / Persistence (`src/lib/db/`)**:
  - บันทึกประวัติเคสที่วิเคราะห์จริงลงไฟล์ JSON ในเครื่อง (`data/runtime-cases.json`) หรือ SQLite โดยแย่งชัดเจนจากไฟล์ Static Reference Data (`src/data/reference/`)

## 2. Single Source of Truth (`src/types/contract.ts`)
- ทุก API Route และ UI Component ต้อง import Data Interface จาก `src/types/contract.ts` เท่านั้น ห้ามประกาศ Type ซ้ำซ้อนแยกกันเอง

## 3. บังคับโครงสร้าง AI Orchestration 4 ด่าน (`src/lib/ai/orchestrator.ts`)
ห้ามเขียนแบบ Single API Call เด็ดขาด! ต้องแยกการทำงานเป็น 4 ขั้นตอนเรียงลำดับและส่ง `pipelineTrace` กลับไปแสดงผลบน UI ทุกครั้ง:
1. **Stage 1 — `extractAndNormalizePlan` (Pre-process + AI Call #1)**:
   - ตรวจสอบขนาด/รูปแบบข้อมูลขาเข้า แปลงเลขไทยเป็นเลขอารบิกเบื้องต้น
   - เรียก AI รอบที่ 1 พร้อมแนบบัญชีชื่อถนนพ้อง (`roadAliases`) เพื่อตรวจว่าเอกสารเกี่ยวกับงานก่อสร้าง/สาธารณูปโภคจริงหรือไม่ (`isRelevant`) และสกัดพิกัดถนนออกเป็น 5 ช่องย่อย (`canonicalRoadId`, `soiRange`, `landmarkStart`, `landmarkEnd`, `roadSide`) พร้อมช่วงเวลาและงบประมาณ
   - หาก `isRelevant === false` ให้หยุดสายพานทันทีและคืนข้อความแจ้งเตือนสุภาพ (ไม่เรียกด่านถัดไป)
2. **Stage 2 — `retrieveCorridorAndProjects` (Deterministic Code Retrieval)**:
   - ใช้โค้ดค้นหาข้อมูลอ้างอิงจริงจาก `src/data/reference/bkk-road-corridors.json` และ `bkk-50-districts.json` ตาม `canonicalRoadId` และเขตที่ได้จากด่าน 1
   - ดึง (ก) ไม้บรรทัดลำดับจุดสังเกตตามระยะกิโลเมตรของถนนเส้นนั้น (`landmarksChainKm`), (ข) แผนงานก่อสร้างและประวัติปูถนนในพื้นที่เดียวกัน และ (ค) บัญชีราคากลางซ่อมผิวจราจร กทม.
3. **Stage 3 — `analyzeConflictAndSynthesizeOrder` (Context-Aware AI Call #2)**:
   - เรียก AI รอบที่ 2 โดยส่งผลสกัดจากด่าน 1 + ไม้บรรทัดระยะ กม. และแผนงานเดิมจากด่าน 2 + กฎจาก `domain-rules.md`
   - คำนวณระยะทับซ้อนบนแนวถนนเดียวกัน (ตรวจสอบฝั่งถนนเลขคี่/เลขคู่ด้วย), ตรวจการชนระยะค้ำประกันสัญญา 2 ปี, คำนวณงบซ่อมผิวจราจรซ้ำซ้อนที่ประหยัดได้ และร่างหนังสือประสานงานราชการไทย
4. **Stage 4 — `applyPostProcessGuardrails` (Validation & Safety Guardrail)**:
   - ตรวจสอบโครงสร้างข้อมูลและขอบเขตตัวเลข (คะแนน 0–100, งบประมาณไม่ติดลบ)
   - ปิดบังเบอร์โทรศัพท์ส่วนตัวหรือเลขบัตรประชาชน 13 หลักหากติดมาจากเอกสาร (`PDPA Masking`)
   - หากความมั่นใจในการสกัดพิกัดต่ำกว่า 60% หรือเอกสารไม่ระบุช่วงซอย/จุดสังเกต ให้บังคับสถานะเป็น `NEEDS_CLARIFICATION` ห้ามฟันธงสั่งระงับงานอัตโนมัติ

## 4. ความเสถียรและการรับมือ Edge Case (Strict No-Fabricated-Data Policy!)
- **ห้ามคืนค่าผลทำนาย AI สำเร็จรูปที่เขียนซ่อนไว้ล่วงหน้าเด็ดขาด** (ผิดกฎ Fabricated Outcome Data = 0 คะแนนหมวด 1 ทันที)
- ใช้ระบบ Timeout (15 วินาทีต่อด่าน) + Auto-Retry 1 ครั้งไปยังโมเดลความเร็วสูง (Fast Fallback Model) หากโมเดลหลักตอบช้า
- ทุก API Route ต้องดักจับ Error และคืน JSON สถานะชัดเจน เพื่อให้หน้าเว็บแสดงป้ายแจ้งเตือนภาษาไทยอย่างสุภาพ ห้ามปล่อยให้หน้าจอขาว (Crash) หรือแสดง Raw Stack Trace เด็ดขาด

## 5. การแบ่งเขตไฟล์ป้องกัน Merge Conflict
- **Dev 1 (AI Lead)**: แก้ไขเฉพาะ `src/lib/ai/` และ `src/app/api/analyze/`
- **Dev 2 (Data & API Lead)**: แก้ไขเฉพาะ `src/data/`, `src/lib/db/`, `src/app/api/cases/`, และ `README.md`
- **Dev 3 (Frontend UX Lead)**: แก้ไขเฉพาะ `src/components/` และ `src/app/page.tsx`
