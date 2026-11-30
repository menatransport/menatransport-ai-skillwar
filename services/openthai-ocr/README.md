# OpenThai OCR Service (Local CPU)

บริการอ่านข้อความภาษาไทยจาก PDF และรูปภาพ ใช้โมเดล `iapp/OpenThai2.2-OCR-Text-20261127` (ONNX, รันบน CPU, Apache-2.0) เว็บ Next.js เรียกใช้ผ่าน `POST /ocr` ในด่านที่ 1 (ดู `src/lib/ai/ocr.ts`)

บริการนี้ไม่บังคับ ถ้าไม่ได้เปิด ระบบจะส่งไฟล์ให้ AI อ่านโดยตรงแทน (ช้ากว่า)

โฟลเดอร์ `models/` อยู่ในรีโปแล้ว (ประมาณ 12 MB) ไม่ต้องดาวน์โหลดโมเดลเพิ่ม

## ติดตั้งครั้งแรก (ต่อเครื่อง)

ต้องใช้ Python 3.11 และ [uv](https://docs.astral.sh/uv/)

```bash
cd services/openthai-ocr
uv venv --python python3.11 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

โฟลเดอร์ `.venv/` มีขนาดประมาณ 230 MB และไม่ถูกเก็บใน git

## เปิดบริการ (พอร์ต 8080)

จากโฟลเดอร์รากของโปรเจกต์:

```bash
npm run ocr
```

หรือเปิดเองในโฟลเดอร์นี้:

```bash
.venv/bin/python openthai_ocr.py --serve --port 8080
```

ตรวจว่าพร้อมใช้งาน: `curl http://127.0.0.1:8080/health` ต้องได้ `{"ok":true,...}`

## ทดสอบจากบรรทัดคำสั่ง

```bash
.venv/bin/python openthai_ocr.py ../../demo-files/test-case1-warranty-clash-donmueang.pdf
.venv/bin/python openthai_ocr.py ไฟล์ใหญ่.pdf --pages 27-28
```

## API

`POST /ocr` รับ JSON `{ "fileBase64": "...", "mimeType": "application/pdf", "maxPages": 3 }`

ผลลัพธ์ที่เว็บใช้:

| ฟิลด์ | ความหมาย |
|---|---|
| `fullTextNormalizedDigits` | ข้อความทั้งหมด เลขไทยแปลงเป็นเลขอารบิกแล้ว |
| `pages[].textNormalizedDigits` | ข้อความรายหน้า |
| `avgConfidencePct` | ความมั่นใจเฉลี่ย 0–100 |
| `totalDurationMs` | เวลาอ่านทั้งหมด |
| `pagesProcessed`, `totalPagesInDocument` | จำนวนหน้าที่อ่านและจำนวนหน้าทั้งหมด |

ค่าที่วัดได้บนเครื่องนี้: PDF ภาษาไทย 1 หน้าใช้ 0.55–0.70 วินาที ความมั่นใจประมาณ 97% รูปที่ไม่มีข้อความ (เช่น รูปแก้วกาแฟ) คืนข้อความว่าง ความมั่นใจ 0%

## ลิขสิทธิ์โมเดล

ดู `models/OpenThai2.2-OCR-Text/NOTICE` และ `README.md` ในโฟลเดอร์โมเดล
