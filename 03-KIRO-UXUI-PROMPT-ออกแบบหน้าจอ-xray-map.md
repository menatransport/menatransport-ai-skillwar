# Prompt ออกแบบ UX/UI ด้วย Kiro (AI-DLC) — BKK Roadwork X-Ray (แผน A)

**ใช้กับ:** Dev 3 (Frontend & Map) บน branch `feat/ui` วันแข่ง 30 พ.ย. 2569
**ต้นแบบดีไซน์:** `bkk-roadwork-xray-map/` (โค้ดที่ทำไว้ก่อน + `design-latest/project/Main.dc.html`)
**ฐานโค้ดที่ใช้จริงวันแข่ง:** `bkk-nextjs-scaffold-ready/` (Next 15 + Tailwind 3 + **MapLibre + PMTiles** เพิ่มใน package.json ก่อน 10:05, `localhost:3000`)

> หลักการ: ให้ Kiro **ออกแบบและเขียน UI ใหม่ในวันแข่ง** โดยใช้ xray-map เป็นแค่ "ภาษาภาพ" (สี ฟอนต์ เลย์เอาต์ พฤติกรรม)
> **ห้ามก๊อปโค้ดหรือข้อมูลเคสจาก xray-map เข้า repo งานแข่ง** เพราะในนั้นมีผลวิเคราะห์ AI ที่เขียนไว้ล่วงหน้า (ดูข้อ 0)

---

## 0. สิ่งที่ต้องรู้ก่อนใช้ (อ่านก่อน 09:45)

| # | เรื่อง | ทำไมสำคัญ | ทำอย่างไร |
|---|---|---|---|
| 1 | `web/src/lib/cases.ts` ของ xray-map มีเคส A–F พร้อมข้อความ `ai`, `conf`, `price/avg` เขียนไว้ตายตัว | ถ้าเอาเข้า repo แข่ง = **Fabricated Outcome Data** (0 คะแนนหมวด 30% / ตัดสิทธิ์) | UI ต้องอ่านเคสจาก `GET /api/cases` และ `POST /api/analyze` เท่านั้น ตอนยังไม่มีเคสให้โชว์ empty state |
| 2 | ระดับความเสี่ยงไม่ตรงกัน: xray-map ใช้ `high/mid/low` (แดง/ส้ม/**ฟ้า**) แต่ `contract.ts` ใช้ `CRITICAL/HIGH/NORMAL/NEEDS_CLARIFICATION` (แดง/ส้ม/**เขียว**/**เหลือง**) | กรรมการเทียบสีกับเกณฑ์ใน steering | ใช้ชุดสีของ contract (ตาราง token ข้อ 2) |
| 3 | xray-map มี 4 หน่วยงาน (bma/water/power/telecom) แต่ domain-rules มี 7 กลุ่ม + `agencyGroup` 10 ค่า | ฟิลเตอร์/legend จะขาด รฟม., ปตท., ทล./กทพ. | legend หน่วยงานต้องครบตาม `agencyGroup` |
| 4 | xray-map มีประเภท "ราคาต่อหน่วยสูงผิดปกติ" (`price`) ซึ่งไม่มีใน contract และ domain-rules | AI ไม่ได้คืนค่านี้ ถ้าโชว์ = ตัวเลขลอย | ตัดออก หรือใช้เฉพาะถ้าโจทย์เสริม 09:45 ขอ (ใส่ใน `extraRequirementResult`) |
| 5 | Stack ต่างกัน: xray-map = Next 16 + Tailwind 4 + shadcn + MapLibre + PMTiles 30 MB + zustand (pnpm, port 3100) / scaffold = Next 15 + Tailwind 3 + Leaflet (npm, port 3000) | `package.json` ล็อกตอน 10:05 ห้ามเพิ่มแพ็กเกจหลังจากนั้น | **✅ ตัดสินใจใหม่ (29 พ.ย.): MapLibre + `bangkok.pmtiles` + style จาก xray-map เพื่อให้แผนที่เหมือน https://bew-uxui-map.vercel.app** (Leaflet + raster tile ทดสอบแล้วได้แค่ภาพเทา ไม่มีสีถนน/สวน/ชื่อไทยแบบต้นแบบ, CARTO ต้องใช้คีย์แล้ว, OSM บล็อก) ต้องเพิ่ม `maplibre-gl` + `pmtiles` ใน `package.json` ใน commit แรกก่อน 10:05 — tile อยู่ในเครื่อง รันได้แม้เน็ตบนเวทีหลุด (ยกเว้นฟอนต์ glyphs → อัดคลิปสำรอง) (ขั้นตอนข้อ 1.4) |
| 6 | xray-map เป็นหน้าเดียว (แผนที่ + dialog) แต่ `product.md` กำหนด **2 views** | ต้องเห็นชัดว่ามีหน้า Intake + Command | View 1 = Intake + 4-stage stepper, View 2 = Command map (เลย์เอาต์ xray-map) |
| 7 | xray-map `AGENTS.md` เตือนว่า Next 16 มี breaking change | scaffold เป็น Next 15 คนละเวอร์ชัน | อย่าให้ Kiro อ่าน docs ของ xray-map มาปนกับ scaffold |
| 8 | Kiro Activity Log ถูกตรวจ | ถ้าวาง UI สำเร็จรูปมาเลย log จะไม่มีร่องรอย AI-DLC | ทำตามลำดับ Steering → Spec (requirements/design/tasks) → Task ทีละข้อ |

---

## 1. ไฟล์ที่ต้องวางก่อนสั่ง Kiro

1. `.kiro/steering/product.md`, `tech.md`, `domain-rules.md` ← ก๊อปจาก `plan-A-roadwork-conflict/steering/` (เติมโจทย์เสริม 09:45 ใน `product.md` ข้อ 3)
2. `.kiro/steering/ui-design.md` ← **ก๊อปบล็อกในข้อ 2 ด้านล่าง**
3. **แคปหน้าจอ xray-map (จำเป็น — Kiro มองไม่เห็นโฟลเดอร์ xray-map เพราะไม่อยู่ใน workspace)** เปิด `cd bkk-roadwork-xray-map/web && pnpm dev` → http://localhost:3100 แล้วแคปทำวันนี้ 6 รูป วางที่ `docs/ui-reference/`:
   `01-command-desktop.png` (หน้าเต็ม + DetailCard เปิด), `02-detail-card.png` (ซูมการ์ด), `03-case-strip.png`, `04-toolbar-navbar.png`, `05-upload-dialog.png`, `06-mobile-390.png`
   แล้วแนบใน Kiro chat ด้วย `#File` ทุกครั้งที่สั่งงาน UI — **รูปคือสิ่งที่ทำให้ได้หน้าตาเหมือนจริง** ส่วน text อธิบายได้ไม่ครบ
   > ห้ามนำ `design-latest/project/Main.dc.html` หรือ `web/src/lib/cases.ts` เข้า repo แข่ง — ทั้งสองไฟล์มีข้อมูลเคสและข้อความ AI ที่เขียนไว้ล่วงหน้า
4. **ข้อมูลแผนที่แบบ static (ไม่ใช่ผล AI — ใส่ได้)** ก๊อปจาก `bkk-roadwork-xray-map/web/public/data/` ไป `public/data/` ของ repo แข่งใน commit แรก 10:00–10:05:
   `bkk-outline.geojson`, `bkk-outline-mask.geojson`, `bkk-districts.geojson`, `bkk-district-labels.geojson` และ `public/tiles/bangkok.pmtiles` (30 MB, ใต้ลิมิต GitHub 100 MB) (**ไม่เอา `cases.geojson`** เพราะเป็นเคสสาธิต 6 ช่วงที่เลือกไว้ก่อน)
   - เพิ่ม `"maplibre-gl": "^5"` และ `"pmtiles": "^4"` ใน `package.json` แล้ว `npm install` ใน commit เดียวกัน
   - ก๊อป `bkk-roadwork-xray-map/web/src/lib/map-style.ts` ไปเป็น `docs/ui-reference/map-style.reference.ts` (เป็นแค่ค่าสี/ความกว้างถนน ไม่มีผล AI) ให้ Kiro ใช้อ้างอิงสร้าง style เอง — เว็บต้นแบบ https://bew-uxui-map.vercel.app ใช้เปิดเทียบได้

---

## 2. Steering: `.kiro/steering/ui-design.md` (ก๊อปทั้งบล็อก)

````markdown
---
inclusion: fileMatch
fileMatchPattern: "src/{components,app}/**"
---
# UI Design System — BKK Roadwork X-Ray (ภาษาภาพเดียวทั้งแอป)

## โทนและผู้ใช้
- ผู้ใช้: วิศวกร/เจ้าหน้าที่อนุญาตขุดถนน สำนักการโยธา กทม. และฝ่ายโยธา 50 เขต — งานราชการ ต้องอ่านง่าย น่าเชื่อถือ ไม่ฉูดฉาด
- โทน "ห้องบัญชาการแผนที่เงียบๆ": พื้นเทาอมเขียวอ่อน แผนที่เป็นพระเอก สีมีไว้บอกความเสี่ยงเท่านั้น
- ห้าม: gradient, glassmorphism, ไอคอนกลอสซี่, การ์ดสีพาสเทลหลายสี, emoji ใน UI, เงาหนา
- ภาษาไทยเป็นหลัก (มีสลับ EN ได้), ใช้ปี พ.ศ. และเดือนย่อไทย (ต.ค. 68)

## Tokens (ประกาศเป็น CSS variables ใน globals.css แล้วใช้ผ่าน Tailwind arbitrary value เช่น bg-[var(--ground)] — ห้ามแก้ tailwind.config.ts เพราะอยู่นอกรั้ว Dev 3)
- พื้น `--ground #EEF0EC` · พื้นแผนที่ `--stage #E9EBE6` · การ์ด `#FFFFFF` · panel `#F7F8F5` · hover `#F1F2EE`
- ตัวอักษร `--ink #111827`, รอง `#374151`, จาง `#6B7280`, เส้น `--line #E3E5E0`
- ฟอนต์ `IBM Plex Sans Thai` (ตัวหนังสือ) + `IBM Plex Mono` (ตัวเลข, เลขโครงการ, ms, km) ผ่าน next/font
- **หน้าเว็บแสดงที่ 90% เป็นค่าเริ่มต้น (desktop ≥820px)**: ทุก size/spacing เป็น rem แล้วตั้ง font-size ของ html = ขนาดที่เลือก × 0.9 (14→12.6px, 16→14.4px, 18→16.2px) — ห้ามใช้ CSS zoom ครอบแผนที่ MapLibre เพราะตำแหน่งคลิก/ลากบน canvas จะเพี้ยน; mobile ใช้ 100%
- ปุ่มสลับขนาดตัวอักษร 14/16/18 scale ทั้ง UI — สำคัญตอนฉายจอเวที
- radius 10px, เส้นขอบ 1px, เงาเบาเฉพาะ panel ที่ลอยบนแผนที่

## สีความเร่งด่วน (ต้องตรงกับ UrgencyLevel ใน src/types/contract.ts เท่านั้น)
| UrgencyLevel | ชื่อไทยบน UI | เส้น/จุด | พื้นป้าย | ตัวอักษรป้าย |
|---|---|---|---|---|
| CRITICAL (75–100) | ระงับ / ต้องยุบรวม | #E0431A | #FDEDE7 | #9A2A0A |
| HIGH (50–74) | ต้องปรับแผน | #F08C00 | #FFF3E0 | #8A4B00 |
| NORMAL (0–49) | อนุมัติได้ | #1F8A4C | #E7F5EC | #14532D |
| NEEDS_CLARIFICATION | ขอข้อมูลเพิ่ม | #CA8A04 | #FEF9C3 | #713F12 |
- สีต้องมาคู่กับข้อความ/ไอคอนเสมอ (ห้ามสื่อด้วยสีอย่างเดียว) และ contrast ผ่าน WCAG AA

## สีหน่วยงาน (legend + เส้นแผนงานเดิม) ตาม agencyGroup
BMA_YOTA/BMA_DRAINAGE/BMA_DISTRICT #334155 · MWA #2F6FED · MEA #D97706 · TELECOM_NT_NBTC #8B5CF6 · MRTA #0F766E · PTT_GAS #B91C1C (เส้นประ) · DOH_EXAT #64748B · OTHER #9CA3AF

## เลย์เอาต์ (ต้นแบบ xray-map)
- Navbar บน: ชื่อระบบ "เอกซเรย์ถนน กทม." + คำโปรย, แท็บสลับ 2 views, ช่องค้นหาถนน/ซอย/เขต (desktop ไม่มีปุ่มภาษา/ขนาดตัวอักษรใน Navbar)
- **Switcher แถบขวา (desktop)**: แคปซูลแนวตั้งชิดขอบขวา 16px กึ่งกลางแนวตั้งของแผนที่ ปุ่ม 40×40 เรียง TH, EN, เส้นคั่น, ก(14) ก(16) ก(18) — ภาษาที่เลือก = พื้น ink ตัวขาว, ขนาดที่เลือก = พื้น hover; mobile ย้ายเป็นปุ่มเดียวใน Navbar "TH · ก ▾" เปิด popover
- ปุ่ม zoom +/− อยู่มุมขวาล่าง (เหนือ attribution) ไม่ใช่ขวาบน
- **ระยะขอบเดียวทั้งจอ 16px**: panel ลอยทุกชิ้น (Toolbar, DetailCard, KPI, Switcher, zoom, CaseStrip) ห่างขอบแผนที่ 16px เท่ากัน และห่างกันเอง 16px; CaseStrip ด้านขวาเว้นที่ให้ปุ่ม zoom (right 76px)
- **ซ่อน scrollbar** ของ DetailCard และ CaseStrip (scrollbar-width:none) แต่ยังเลื่อนได้; ทั้งหน้า desktop ต้องไม่มี scroll (h-dvh overflow-hidden) และ scrollWidth = ความกว้างจอ
- legend สีความเร่งด่วนเป็นแถบเล็กแนวนอนอยู่ขวาของหัว CaseStrip (ไม่ทำเป็นกล่องลอยแยก)
- fitBounds กรุงเทพฯ ต้องเผื่อ padding ให้ KPI (บน), CaseStrip (ล่าง), คอลัมน์ซ้าย และ Switcher (ขวา)
- Desktop (≥820px): แผนที่เต็มพื้นที่, คอลัมน์ซ้ายลอยกว้าง 28rem (เครื่องมือ + DetailCard), แถบเคสแนวนอนด้านล่าง (CaseStrip)
- Mobile (<820px): แผนที่สูง 420px อยู่บน แล้ว panel เรียงลงด้านล่าง, dialog กลายเป็น bottom sheet
- Attribution "© OpenStreetMap contributors · Protomaps" มุมขวาล่างแผนที่ (บังคับ)
- ภาพอ้างอิงอยู่ใน docs/ui-reference/*.png — ต้องเปิดดูก่อนออกแบบทุกครั้ง และทำให้ใกล้ภาพที่สุด

## หน้าตาแผนที่ (ต้องดูเงียบ ไม่แย่งสีความเสี่ยง)
- **เครื่องมือแผนที่ = MapLibre GL + PMTiles (เหมือนเว็บต้นแบบ https://bew-uxui-map.vercel.app 100%)** ไม่ใช้ Leaflet/raster tile
  - basemap = public/tiles/bangkok.pmtiles (มีข้อมูลเฉพาะกรุงเทพฯ + ขอบ 300 ม. → นอก กทม. ไม่มีแผนที่ให้โหลดเลย รันออฟไลน์ได้)
  - style ทำตาม docs/ui-reference/map-style.reference.ts ทุกค่าสี/ความกว้างถนน (โทน "road atlas": พื้น #FCFBF8, ทางด่วนสีเขียวอมฟ้า #D2E7E3 ขอบ #86B5AE, ถนนหลักขาวขอบ #BCC4CE, สวน #DCEFD9, น้ำ #B9DCF0, ชื่อถนนภาษาไทย) — ฟอนต์ glyphs จาก protomaps.github.io/basemaps-assets
  - map options: renderWorldCopies:false, dragRotate:false, pitchWithRotate:false, touchPitch:false, ปิดหมุนด้วยนิ้ว/คีย์บอร์ด, attributionControl ของตัวเอง
- **ขอบเขตกรุงเทพฯ (ใช้ outline ที่ union จาก 50 เขต ไม่ใช้ bkk-boundary ที่มีแถบทะเล)**:
  - mask = public/data/bkk-outline-mask.geojson สี #E7EAEE fill-opacity 0.85 → นอก กทม. เป็นพื้นเทาเรียบ
  - ขอบจังหวัด = public/data/bkk-outline.geojson 3 ชั้น: เรือง #C9D6EE (กว้าง 7→22 ตาม zoom, blur) + ขาว + เส้น #5B6B8C (1.6→2.8)
  - ขอบ 50 เขต public/data/bkk-districts.geojson เส้นประ #A8A3B8 [3,2]; ชื่อเขต bkk-district-labels.geojson #6B6880 halo #FCFBF8 (zoom 9.5–15.5)
- **การลากแผนที่ (ไม่ติดขอบจังหวัด)**:
  - minZoom 9.5 (ถ้ามีแถบ KPI ทับด้านบนใช้ 9), maxZoom 18, เปิดครั้งแรก fitBounds BKK_BOUNDS [[100.327,13.493],[100.939,13.955]]
  - map.setPadding = พื้นที่ที่ panel ลอยบัง (ซ้าย = ขอบขวาคอลัมน์ซ้าย+24, บน = ใต้ KPI+12, ล่าง = เหนือ CaseStrip+12, ขวา 84)
  - maxBounds คำนวณใหม่ทุก moveend/resize = BKK_BOUNDS ขยายออกด้วย (padding แต่ละด้าน + 280px) × องศาต่อพิกเซล ณ zoom ปัจจุบัน (k = 360 / (512 × 2^zoom)) → ลากกรุงเทพฯ ออกมาจากใต้ panel ได้ทุกมุม และลากเลยขอบจังหวัดได้ ~280px แต่ไม่หลุดไปจังหวัดอื่นไกลๆ
  - ห้ามตั้ง maxBounds ระหว่างกำลัง fly (อย่าเรียกใน render) — เรียกแค่ใน moveend
- ซูมไปที่เคส: map.fitBounds(bbox ของเส้นเคส, { padding: 40, maxZoom: 15, duration: 700 }) หลัง setPadding และ setMaxBounds(null) ชั่วคราว; ใช้ flag ready จาก event 'load' (อย่าใช้ map.loaded() เพราะเป็น false ตอน tile ยังโหลด)
- เส้นเคส: GeoJSON source + 2 layer (ขอบขาว w+4, เส้นสี w) โดย w=12/o=1 เมื่อเลือก, w=8/o=0.75 ปกติ
- ป้ายเคส = maplibregl.Marker HTML แบบ pill สูง 30px radius เต็ม เงาเบา: วงกลมเลข 18px สีความเสี่ยง + ชื่อถนนย่อ "ถ.สุขุมวิท"; ที่เลือก = พื้น ink ตัวขาว วงกลมเลขกลับสี — ห้ามล้าง style ของ element marker (MapLibre ใช้ transform จัดตำแหน่ง)
- ปุ่ม zoom ทำเองเป็นกล่องขาว radius 12 มุมขวาล่าง

## สเปกคอมโพเนนต์ (ลอกจากภาพ docs/ui-reference)
- **Navbar**: พื้นขาว ขอบล่าง 1px, padding 10px 20px. ซ้าย = โลโก้กล่องสี ink 34px radius 9 ไอคอนกรอบสแกน+กราฟเส้นสีขาว, ชื่อ 1.05rem ตัวหนา + คำโปรย .78rem สีจาง. ขวา = ช่องค้นหา, แท็บ 2 views (segmented), ปุ่มหลักทึบสี ink ตัวขาว สูง 40 radius 10
- **Toolbar ลอย** (บนสุดคอลัมน์ซ้าย): แคปซูลขาว radius 14 border 1px เงา 0 4px 16px rgba(17,24,39,.08) padding 4px; ปุ่ม "ตัวกรอง" มีไอคอน+ข้อความ+badge นับจำนวนวงกลมดำ, ตามด้วยเส้นคั่น และปุ่มไอคอน 40×40 (แดชบอร์ด, ยื่นเอกสาร)
- **DetailCard**: การ์ดขาว radius 18 เงา 0 10px 32px rgba(17,24,39,.12) แบ่งส่วนด้วยเส้น #EEF0EC
  - ความสูงยืดหยุ่น: คอลัมน์ซ้ายเป็น flex column (top/bottom 16px), DetailCard = flex 0 1 auto + min-height 0 → สูงตามเนื้อหา ถ้ายาวเกินจะยืดลงไปชิดขอบล่าง (เว้น 16px) แล้ว scroll ภายในการ์ด โดยแถบปุ่มล่างติดอยู่เสมอ (sticky) — ห้ามตั้ง max-height เป็นค่าคงที่ เช่น calc(100dvh - 190px) และห้ามยืดเต็มความสูงเมื่อเนื้อหาสั้น
  - หัวการ์ด: พื้นสีอ่อนของระดับความเสี่ยง, วงกลมเลขเคส 28px + ชื่อระดับตัวหนาสีเข้มของระดับ + "AI {confidenceScore}%" ฟอนต์ mono + ปุ่มปิด X; ชื่อถนน 1.45rem ตัวหนา; ช่วงซอย .9rem; บรรทัดเขตมีไอคอน MapPin; ป้าย conflictType เป็น pill ขาวขอบเทา
  - ช่วงเวลางาน: หัวข้อ eyebrow (.7rem ตัวหนา ตัวพิมพ์ใหญ่ letter-spacing .06em สีจาง) + แท่งเวลา 12px radius 6 ต่อโครงการ สีตามหน่วยงาน, ช่วงที่ซ้อนกันเป็นลายเฉียงแดงจาง (repeating-linear-gradient 135deg rgba(224,67,26,.16)), แกนเดือนด้านล่างฟอนต์ mono
  - ตัวเลขผลกระทบ: financialImpactTHB และ reducedLaneClosureDays เป็นตัวเลขใหญ่ mono
  - กล่อง "คำแนะนำจาก AI": พื้นสี ink ตัวขาว radius 14 ไอคอน Cpu แสดง aiReasoningBullets
  - `<details>` "ข้อมูลที่ AI สกัดจากเอกสาร" เป็นตาราง 2 คอลัมน์ (ถนน, ช่วง, ฝั่ง, ระยะเวลา, km)
  - แถบปุ่มติดล่าง (sticky): ปุ่มหลักทึบสี ink สูง ≥44px + ปุ่มรองขาวขอบเทา
- **CaseStrip** (แถบล่างลอยบนแผนที่, เลื่อนแนวนอน): หัว "รายการที่ AI พบ · {n}" ป้ายขาวโปร่ง; การ์ดกว้าง 16.85rem radius 14 เงาเบา: บรรทัด 1 จุดสีความเสี่ยง + ระดับ · เขต (.7rem), บรรทัด 2 ถนน+ช่วง ตัวหนา ตัดคำ, บรรทัด 3 สรุปสั้น; การ์ดที่เลือกขอบ 2px สี ink; เมื่อ DetailCard เปิด แถบเลื่อนไปเริ่มขวาของคอลัมน์ซ้าย
- **Dialog**: desktop = modal กลางจอ radius 18, mobile (<820px) = bottom sheet; ปุ่มยืนยันทึบสี ink อยู่ขวาล่าง
- **View 1 Intake**: ใช้ภาษาภาพเดียวกัน — พื้น ground, การ์ดขาว radius 18 สองคอลัมน์ (ซ้าย dropzone ขอบประ 2px #DADDD7 radius 14 + ตัวเลือก, ขวา stepper 4 ด่าน + การ์ดผล) บน mobile เรียงซ้อน
- **City Intro (เหมือน https://bew-uxui-map.vercel.app ทุกจังหวะ)** — component CityIntro ทับบนแผนที่ (pointer-events none, aria-hidden) เล่นครั้งเดียวตอนโหลด แล้ว unmount เมื่อ animationend:
  - ชั้น: veil เต็มแผนที่ rgb(238 240 236/.55) + backdrop-filter blur(3px) saturate(.8) → วงเรือง radial ขาว 38rem กลางพื้นที่ว่าง (desktop เริ่มหลังคอลัมน์ซ้าย left = 28rem+2rem) → กลุ่มข้อความกลาง gap 12px
  - ข้อความ 4 บรรทัด: eyebrow "BANGKOK METROPOLIS" (Plex Mono .72rem ตัวหนา 600 letter-spacing .42em สี rgb(30 58 95/.7)) · หัวเรื่อง "กรุงเทพมหานคร" (clamp(2.6rem,6.5vw,4.6rem) ตัวหนา #14284A text-shadow 0 2px 18px ขาว .9) · เส้นคั่น 1px กว้าง 10rem gradient โปร่ง→rgb(30 58 95/.55)→โปร่ง · บรรทัดรอง "50 เขต · 1,569 ตร.กม." (.85rem letter-spacing .08em)
  - จังหวะ (cubic-bezier(.16,1,.3,1)): veil fade .6s · glow fade .8s · eyebrow ตัวอักษรหุบจาก letter-spacing .9em 1.1s หน่วง .1s · หัวเรื่องลอยขึ้น 14px จาก blur 8px 1s หน่วง .2s · เส้นคั่นลากออกจากกลาง scaleX(0→1) .9s หน่วง .55s · บรรทัดรอง fade .7s หน่วง .75s
  - ออก: ทั้งชั้นที่ 2.5s → opacity 0 + scale(1.04) + blur(4px) ใน .9s cubic-bezier(.4,0,.2,1) แล้วลบออกจาก DOM (รวม ~3.4 วินาที)
  - prefers-reduced-motion: ไม่มี animation ย่อย แสดงนิ่งแล้ว fade ออกที่ 1.6s ใน .6s
- การเคลื่อนไหว: transition 200–250ms เท่านั้น, เคารพ prefers-reduced-motion

## กฎข้อมูล (สำคัญที่สุด)
- ทุกตัวเลข ข้อความ AI ร่างหนังสือ และเคส มาจาก fetch('/api/analyze') / fetch('/api/cases') ตาม Type ใน src/types/contract.ts เท่านั้น
- ห้าม hardcode เคสตัวอย่าง ผลวินิจฉัย คะแนน หรือข้อความ AI ใน component ใดๆ ถ้ายังไม่มีข้อมูล ให้แสดง empty state
- ข้อมูลอ้างอิงแบบ static (เส้นถนนจาก bkk-road-corridors.json, ขอบเขต 50 เขต) ใช้วาดแผนที่ได้ เพราะไม่ใช่ผลทำนาย
````

---

## 3. Prompt หลัก: สร้าง Spec `frontend-ui` (Kiro → Specs → + Create New Spec)

**ทางเลือก A (แนะนำ — เร็ว, log ชัด):** Kiro Spec Mode ตั้งชื่อ `frontend-ui` แล้ววางทั้งบล็อก

```text
ออกแบบ UX/UI และสร้างหน้าเว็บของระบบ "BKK Roadwork & Utility Conflict X-Ray" (ด่านเอ็กซเรย์ก่อนเซ็นใบอนุญาตขุดถนน กทม.) บน Next.js App Router ใน src/app/page.tsx และ src/components/
อ่านและยึด .kiro/steering/ ทั้ง 4 ไฟล์ (product.md, tech.md, domain-rules.md, ui-design.md) อย่างเคร่งครัด และใช้ Type จาก src/types/contract.ts เท่านั้น
หน้าตาต้องเหมือนภาพอ้างอิงใน docs/ui-reference/ (แนบมาด้วย) ให้มากที่สุด — สี ระยะ radius เงา ตำแหน่ง panel ลอยบนแผนที่ ใน design.md ให้ระบุว่าแต่ละ component ตรงกับภาพไหน

เป้าหมาย UX: กรรมการเข้าใจระบบภายใน 2 นาทีแรกของ Demo — "อัปโหลดใบคำขอขุด 1 ใบ → เห็น AI ทำงาน 4 ด่าน → เห็นจุดชนบนแผนที่ + งบที่ประหยัดได้ → กดออกหนังสือสั่งการ 1 คลิก"

ขอ Spec กระชับแบบ Hackathon MVP (requirements.md ใช้รูปแบบ EARS, design.md มี component tree + state + wireframe ASCII ทั้ง desktop และ mobile, tasks.md ไม่เกิน 6 tasks) ครอบคลุม:

1. App Shell
   - Navbar: ชื่อ "เอกซเรย์ถนน กทม." + คำโปรย "ตรวจแผนขุดข้าม 7 หน่วยงาน ก่อนเซ็นอนุญาต", แท็บสลับ 2 มุมมอง (ยื่นตรวจแผนขุด | ศูนย์บัญชาการ), ช่องค้นหา
   - Switcher แถบขวาแนวตั้ง (TH/EN + ขนาดตัวอักษร 14/16/18) และระยะขอบ 16px เท่ากันทั้งจอ ตาม ui-design.md
   - ไม่มีหน้า Login

2. View 1 — ยื่นตรวจแผนขุด (Intake)
   - Dropzone ใหญ่ ลาก PDF/JPG/PNG วางได้ หรือกดเลือกไฟล์ + แท็บ "วางข้อความ" (textarea) → ส่ง AnalyzeRequest (inputMode FILE ส่ง base64 / TEXT ส่ง rawText) ไป POST /api/analyze
   - ตัวเลือกเขต (selectedDistrict) แบบไม่บังคับ
   - Live 4-Stage Pipeline Stepper แนวตั้ง แสดงจาก pipelineTrace: เลขด่าน, stageLabelTH, ไอคอนสถานะ (SUCCESS/WARNING/BLOCKED/SKIPPED), durationMs เป็นตัวเลข mono, summaryTH
     ระหว่างรอผล แสดงด่านที่กำลังทำแบบ pulse (เป็น animation รอเท่านั้น ห้ามแสดงข้อความผลลัพธ์ปลอม)
   - การ์ดผลลัพธ์: ป้ายสี UrgencyLevel + severityScore ตัวใหญ่ + confidenceScore, ถนนมาตรฐาน/ช่วงซอย/ฝั่งถนน (แปล roadSide เป็นไทย: ซอยเลขคี่, ซอยเลขคู่, ขาเข้า, ขาออก, ทั้งสองฝั่ง, ไม่ระบุ), conflictType เป็นภาษาไทย, financialImpactTHB, aiReasoningBullets 3 ข้อ, referenceSourcesUsed
   - ปุ่ม "ดูบนแผนที่" พาไป View 2 และเลือกเคสนี้

3. View 2 — ศูนย์บัญชาการจุดขุดซ้ำซ้อน (Command) ตามเลย์เอาต์ใน ui-design.md
   - แผนที่ src/components/BangkokRoadMap.tsx (MapLibre GL + PMTiles จาก public/tiles/bangkok.pmtiles, dynamic import ssr:false) ทำตามหัวข้อ "หน้าตาแผนที่" ใน ui-design.md ทุกข้อ และให้หน้าตาเหมือน https://bew-uxui-map.vercel.app (style อ้างอิง docs/ui-reference/map-style.reference.ts, mask นอกกรุงเทพฯ 0.85, ขอบจังหวัด 3 ชั้น, เส้นประ 50 เขต, ป้ายเคสแบบ pill) ลากแผนที่ได้อิสระเลยขอบจังหวัด ~280px ด้วย maxBounds แบบไดนามิกตาม padding ของ panel วาดเส้นถนนของแต่ละเคสด้วยสี UrgencyLevel, โครงการที่ชนกัน (conflictingProjects) วาดเส้นบางสีหน่วยงาน, คลิกเส้น = เลือกเคส + fly ไปที่เคส
   - KPI 4 ช่องด้านบน คำนวณจาก GET /api/cases: จำนวนเคส CRITICAL, งบซ่อมผิวที่ประหยัดได้รวม (ล้านบาท), วันปิดช่องจราจรที่ลดได้รวม, จำนวนเคสรอพิจารณา
   - CaseStrip/รายการเคส เรียงตาม severityScore มาก→น้อย ฟิลเตอร์ตาม UrgencyLevel และหน่วยงาน
   - DetailCard: ข้อมูลเคส, แถบเวลา startMonth–endMonth เทียบโครงการที่ชน (timeline ต.ค.–ก.ย. ปีงบ), ร่างหนังสือ officialOrderDraft (ดูเต็ม/คัดลอก), ปุ่ม 3 สถานะ PATCH /api/cases/[id]:
     "อนุมัติออกหนังสือสั่งยุบรวม" (APPROVED_ORDERED), "ชะลอ ส่งเขตลงสำรวจ" (HOLD_FOR_SURVEY), สถานะปัจจุบัน PENDING_REVIEW
   - เคส NEEDS_CLARIFICATION ห้ามมีปุ่มอนุมัติ ให้แสดง "ขอผังกิโลเมตร/จุดสังเกตเพิ่ม" แทน

4. ทุกสถานะของหน้าจอ (ต้องอยู่ใน requirements)
   - empty (ยังไม่มีเคส: ชวนไปยื่นเอกสารใบแรก), loading (skeleton), error (ok:false → กล่องเหลืองสุภาพแสดง userMessageTH และ pipelineTrace ที่ทำได้ถึงด่านไหน), ไฟล์ผิดชนิด/ใหญ่เกิน, IRRELEVANT_INPUT (เช่น รูปแก้วกาแฟ), AI_PROVIDER_ERROR (ปุ่มลองใหม่)
   - ห้ามหน้าขาว ห้ามแสดง stack trace ครอบด้วย error boundary
   - ข้อมูลส่วนบุคคลแสดงตามที่ API mask มาแล้วเท่านั้น

5. คุณภาพ
   - Responsive: desktop ≥820px, mobile <820px (ตาม ui-design.md), ฉาย 1920×1080 ผ่าน HDMI แล้วอ่านออกจากท้ายห้อง
   - Accessibility: ปุ่มมี label, focus ring, กดด้วยคีย์บอร์ดได้, สีคู่ข้อความ
   - ตัวเลขเงินใช้ Intl.NumberFormat('th-TH'), วันที่เป็น พ.ศ.

[STRICT FILE BOUNDARY — ห้ามฝ่าฝืนเด็ดขาด]:
อนุญาตให้สร้างและแก้ไขไฟล์เฉพาะใน src/components/, src/app/page.tsx, src/app/globals.css และ .kiro/specs/frontend-ui/ เท่านั้น!
ห้ามสร้างหรือแก้ไข src/lib/ai/, src/app/api/, src/data/, package.json, tailwind.config.ts หรือ src/types/contract.ts เด็ดขาด
ห้ามติดตั้งแพ็กเกจใหม่ ใช้ได้เฉพาะ react, next, maplibre-gl, pmtiles, lucide-react, clsx, tailwind-merge ที่มีอยู่แล้ว
ห้าม hardcode เคส ผลวิเคราะห์ คะแนน หรือข้อความ AI ใดๆ ในโค้ด UI
```

**ทางเลือก B (ใช้ `/aidlc` ตัวเต็ม — เลือก agent `aidlc` เท่านั้น ห้ามรันความลึกปกติ):**

```text
/aidlc --depth minimal --test-strategy minimal --review none "ออกแบบ UX/UI และสร้าง frontend 2 views (Intake + Command map) ของ BKK Roadwork X-Ray บน localhost:3000 ตาม .kiro/steering/ui-design.md และ src/types/contract.ts แก้ได้เฉพาะ src/components/, src/app/page.tsx, src/app/globals.css ห้ามเพิ่มแพ็กเกจ ห้าม hardcode ผล AI จบที่ด่าน build-and-test ข้ามด่าน deployment"
```
ตอบไฟล์ `*-questions.md` หลัง `[Answer]:` ให้สั้น แล้วบอกในแชทว่า "ตอบแล้ว"

---

## 4. ตรวจ Spec ก่อนกด Run Tasks (PM อนุมัติใน PR — ได้คะแนน AI-DLC "AI เสนอ มนุษย์ตัดสิน")

เช็ค `requirements.md` / `design.md` / `tasks.md` ว่ามีครบ:
- [ ] 2 views + แท็บสลับ ไม่มี Login
- [ ] สี 4 ระดับตรง contract (แดง/ส้ม/เขียว/เหลือง) — ไม่มีฟ้าเป็นระดับความเสี่ยง
- [ ] legend หน่วยงานครบ 7 กลุ่ม (รวม รฟม., ปตท. เส้นประ, ทล./กทพ.)
- [ ] empty / loading / error / IRRELEVANT_INPUT / NEEDS_CLARIFICATION ครบ
- [ ] ไม่มี mock data หรือ sample cases ใน component
- [ ] ไม่แตะไฟล์นอกรั้ว และไม่มี `npm install`
- [ ] tasks ไม่เกิน 6 ข้อ เรียง: shell+tokens → Intake+stepper → map → Command KPI/list/detail → states → responsive/a11y

ถ้าไม่ครบ พิมพ์ใน Kiro: `แก้ requirements.md ให้เพิ่ม <ข้อที่ขาด> แล้วปรับ design.md และ tasks.md ให้สอดคล้อง ยังไม่ต้องเขียนโค้ด`

---

## 5. Prompt ต่อยอดระหว่าง Construction (สั่งทีละข้อหลังทำ task หลักเสร็จ)

**5.1 ทดสอบโดยยังไม่มี backend** (ใช้ได้เฉพาะเครื่อง Dev 3 ห้าม commit)
```text
สร้างไฟล์ทดสอบ src/components/__dev__/fixtures.ts ที่ export ตัวอย่าง AnalyzeApiResponse ทั้ง ok:true และ ok:false ไว้เทสต์หน้าตาเท่านั้น และให้ page.tsx ใช้เฉพาะเมื่อ process.env.NEXT_PUBLIC_UI_FIXTURES === "1"
เพิ่ม src/components/__dev__/ ลงใน .git/info/exclude (ไม่ใช่ .gitignore) เพื่อไม่ให้ขึ้น GitHub
```
> ก่อน merge 12:00 ต้องลบ fixtures และเงื่อนไขนี้ออก — กรรมการตรวจ repo ถ้าเจอข้อมูลผล AI ที่เขียนเอง = เสี่ยงตัดสิทธิ์

**5.2 ขัดเกลาให้ "อ่านจบใน 5 วินาที" บนจอเวที**
```text
ทบทวนหน้า Intake และ Command ตาม ui-design.md: ให้ป้าย UrgencyLevel และ severityScore เป็นจุดสายตาแรก, financialImpactTHB เป็นจุดที่สอง, ตัดข้อความซ้ำ, ทุกตัวเลขใช้ฟอนต์ mono, ทดสอบที่ขนาดตัวอักษร 18px ว่าไม่มีอะไรล้นกรอบ แก้เฉพาะไฟล์ในรั้ว Dev 3
```

**5.3 การ์ดโจทย์เสริมหน้างาน (09:45)**
```text
เพิ่มการ์ด "ผลตามเงื่อนไขพิเศษหน้างาน" ใน DetailCard ที่แสดง caseRecord.extraRequirementResult แบบ key/value อัตโนมัติ (ถ้าไม่มีให้ซ่อน) โจทย์เสริมคือ: <วางข้อความที่ PM จด>
```

**5.4 หนังสือสั่งการ 1 คลิก**
```text
ทำปุ่ม "ร่างหนังสือสั่งยุบรวมแผนขุด" ให้เปิด dialog แสดง officialOrderDraft แบบกระดาษราชการ (ฟอนต์ Sarabun ถ้าโหลดผ่าน next/font ได้ ไม่งั้นใช้ Plex Sans Thai) มีปุ่มคัดลอก และปุ่มพิมพ์ (window.print พร้อม print CSS ซ่อนส่วนอื่น) ห้ามแต่งข้อความเพิ่มเอง
```

---

## 6. เช็คลิสต์ UI ก่อน Code Freeze (PM เทสต์ด้วย `demo-stage-ready-files/`)

- [ ] เปิดเทียบกับ https://bew-uxui-map.vercel.app — สีถนน/สวน/น้ำ ชื่อไทย ขอบจังหวัด ป้าย pill เหมือนกัน
- [ ] ลากแผนที่ไปทุกทิศ → ลากกรุงเทพฯ ออกจากใต้ panel ได้ ไม่ติดขอบจังหวัด แต่ไปไกลเกิน ~280px ไม่ได้; ซูมออกสุดไม่เห็นทั้งประเทศ (เช็ค 1920×1080 และ 390px)
- [ ] ปิดเน็ตแล้วแผนที่ยังขึ้น (pmtiles อยู่ในเครื่อง)
- [ ] อัปโหลดไฟล์ปกติ → เห็น stepper วิ่งครบ 4 ด่านพร้อม ms จริง
- [ ] รูปไม่เกี่ยวข้อง → กล่องเหลืองสุภาพ ไม่ crash
- [ ] เอกสารพิกัดคลุมเครือ → ป้ายเหลือง NEEDS_CLARIFICATION ไม่มีปุ่มอนุมัติ
- [ ] เคสชนค้ำประกัน → เส้นแดงบนแผนที่ + งบประหยัด + ร่างหนังสือ
- [ ] กดอนุมัติ → สถานะเปลี่ยน, KPI อัปเดต, รีเฟรชแล้วยังอยู่
- [ ] ฉายจอ 1920×1080 ขนาดตัวอักษร 16–18 อ่านได้, mobile 390px ไม่ล้น
- [ ] ไม่มี scrollbar โผล่ที่การ์ด/แถบเคส, ขอบ panel ห่างขอบจอ 16px เท่ากันทุกด้าน, Switcher อยู่ขวากลางจอ
- [ ] `grep -ri "mock\|fixture\|sample" src/components` ไม่เจอข้อมูลผล AI
- [ ] `.kiro/` ไม่อยู่ใน `.gitignore`, `.env.local` ไม่ขึ้น Git
