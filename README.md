# BKK Roadwork & Utility Conflict X-Ray

ระบบตรวจแผนงานขุดถนนและสาธารณูปโภคในกรุงเทพฯ ว่าซ้อนทับกับโครงการเดิมหรือไม่ รับเอกสารเป็นข้อความ, PDF หรือรูปภาพ แล้ววิเคราะห์ 4 ด่าน: อ่านและสกัดพิกัด, ดึงข้อมูลอ้างอิง, วิเคราะห์การซ้อนทับ, ตรวจความปลอดภัยและปิดบังข้อมูลส่วนบุคคล

ข้อกำหนดโปรเจกต์อยู่ใน `.kiro/steering/` และ spec อยู่ใน `.kiro/specs/roadwork-conflict-xray/`

## ติดตั้งครั้งแรก

```bash
npm install
cp .env.example .env.local     # แล้วใส่ GEMINI_API_KEY (ขอได้ที่ https://aistudio.google.com)
```

OCR (ไม่บังคับ แต่เร็วกว่าและแม่นกว่าสำหรับ PDF/รูปภาษาไทย) ดูวิธีติดตั้งที่ `services/openthai-ocr/README.md`

## รันเดโม (คู่มือก่อนขึ้นเวที)

1. เปิด OCR ที่พอร์ต 8080 (หน้าต่างที่ 1): `npm run ocr`
2. สร้างและเปิดเว็บแบบ production ที่พอร์ต 3000 (หน้าต่างที่ 2): `npm run build` แล้ว `npm run start`
   ใช้โหมดนี้บนเวที ไม่มีการคอมไพล์ตอนกดครั้งแรกและไม่มี hot reload
3. ตรวจความพร้อม: `npm run preflight` (ต้องไม่มี ✗)
4. ทดสอบเรียก AI จริง 1 ครั้ง: `npm run analyze -- ping`
5. อุ่นเครื่อง: รันตัวอย่างและไฟล์ใน `demo-files/` อย่างละ 1 รอบ เพื่ออุ่นโมเดล OCR และการเชื่อมต่อ AI
6. เตรียม hotspot มือถือสำรอง เพราะการเรียก AI ต้องใช้อินเทอร์เน็ต

ถ้า AI ใช้ไม่ได้ ระบบจะแจ้งข้อความภาษาไทยและให้ลองใหม่ ระบบไม่แต่งผลลัพธ์แทน

## ทดสอบใน terminal

```bash
npm run analyze -- ping                                          # ตรวจ key และโมเดล
npm run analyze -- demo-files/test-case1-warranty-clash-donmueang.pdf
npm run analyze -- --sample 2                                    # ตัวอย่างข้อความจาก demo-test-inputs-planA.md
npm run analyze -- --text "ประกาศขุดวางท่อ ..." --json           # ดูผลลัพธ์เต็ม
```

ไม่บันทึกลงประวัติเคส

## ไฟล์ทดสอบ (`demo-files/`)

| ไฟล์ | ผลที่ควรเห็น (มาจากข้อมูลอ้างอิงจริง ไม่ได้เก็บผลไว้ล่วงหน้า) |
|---|---|
| `test-case1-warranty-clash-donmueang.pdf` | ถนนเทิดราชัน ดอนเมือง ผ่าถนนในระยะค้ำประกัน |
| `test-case2-joint-trench-rama9-odd-side.pdf` | พระราม 9 ฝั่งคี่ ซ้อนกับโครงการเดิม ควรขุดร่วมกัน |
| `test-case3-opposite-side-rama9-even-side.pdf` | พระราม 9 ฝั่งคู่ คนละฝั่ง เตือนคอขวดเท่านั้น |
| `test-case4-irrelevant-coffee-cup.png` | ไม่ใช่เอกสารแผนงาน ถูกตัดทิ้งก่อนเรียก AI |

## API

| Route | หน้าที่ |
|---|---|
| `POST /api/analyze` | รับ `{ text?, file?: { mimeType, base64 } }` คืน `{ caseId, result, pipelineTrace }` หรือ `{ errorCode, message, pipelineTrace? }` |
| `GET /api/cases` | รายการเคสที่บันทึกไว้ |
| `GET /api/cases/[id]` | เคสเดียว |
| `GET /api/health` | OCR พร้อมหรือไม่ AI ตั้งค่าครบหรือไม่ ไฟล์ข้อมูลอ้างอิงครบหรือไม่ (ชื่อเท่านั้น ไม่มีค่า key) |

ชนิดข้อมูลทั้งหมดอยู่ใน `src/types/contract.ts` ที่เดียว

## โครงสร้างหลัก

```
src/lib/ai/         orchestrator, client (Gemini), conflictMath, guardrails, relevanceGuard, ocr
src/lib/reference/  โหลดข้อมูลอ้างอิงจาก src/data/reference/
src/lib/db/         เก็บเคสที่ data/runtime-cases.json (ไม่ถูก commit)
src/app/api/        route ทั้งหมด
services/openthai-ocr/  บริการ OCR (Python)
```

## ข้อควรรู้

- ราคากลางที่ใช้คำนวณงบที่ประหยัดได้: แอสฟัลต์ 650, ค.ส.ล. 1,200 บาท/ตร.ม., กว้าง 2.5 ม., จัดการจราจร 150,000 บาท/กม. (ตาม `domain-rules.md`)
- งานที่ "วางแผนไว้" ใน `bkk-road-corridors.json` เป็นข้อมูลจำลองเพื่อทดสอบ (ตามหมายเหตุในไฟล์) มีเพียงรายการค้ำประกันสัญญาที่อ้างอิงข้อมูลจริง
- ระบบปิดบังเบอร์โทรและเลขบัตรประชาชนในข้อความก่อนส่งให้ AI และในผลลัพธ์ แต่ไฟล์ PDF/รูปที่ต้องส่งให้ AI อ่านตรงๆ (เมื่อ OCR ใช้ไม่ได้) จะถูกส่งทั้งไฟล์
- แพ็กเกจฟรีของ Gemini API ระบุว่าข้อมูลที่ส่งอาจถูกนำไปปรับปรุงผลิตภัณฑ์ ใช้เอกสารจำลองเท่านั้นกับแพ็กเกจฟรี ถ้าจะใช้เอกสารจริงให้ใช้แพ็กเกจที่ชำระเงิน
