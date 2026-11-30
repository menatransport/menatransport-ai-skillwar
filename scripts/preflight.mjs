// Pre-demo check. Run: npm run preflight
// Checks the AI settings, the reference files and the OCR service. No extra packages needed.
// Exit code 1 when the AI settings or a reference file is missing. A missing OCR service is only a warning.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();

// Read .env.local the way Next.js does (process.env wins over the file)
const fileEnv = {};
const envPath = path.join(root, ".env.local");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) fileEnv[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
const env = { ...fileEnv, ...process.env };

let errors = 0;
let warnings = 0;
const ok = (text) => console.log(`  ✓ ${text}`);
const warn = (text) => {
  warnings++;
  console.log(`  ⚠ ${text}`);
};
const bad = (text) => {
  errors++;
  console.log(`  ✗ ${text}`);
};

console.log("ตรวจความพร้อมก่อนเดโม\n");

console.log("AI");
const provider = (env.AI_PROVIDER || "gemini").toLowerCase();
if (!existsSync(envPath)) warn("ไม่พบไฟล์ .env.local (คัดลอกจาก .env.example แล้วใส่ค่า)");
if (provider !== "gemini") {
  bad(`เวอร์ชันนี้รองรับเฉพาะ AI_PROVIDER=gemini (ตอนนี้ตั้งเป็น ${provider})`);
} else if (!env.GEMINI_API_KEY || !env.GEMINI_API_KEY.trim()) {
  bad("ยังไม่ได้ตั้งค่า GEMINI_API_KEY ในไฟล์ .env.local");
} else {
  ok(`ตั้งค่า Gemini แล้ว โมเดลหลัก ${env.AI_MODEL || "gemini-4-hydrogen"} สำรอง ${env.AI_FALLBACK_MODEL || "gemini-3.5-flash-lite"}`);
  console.log("    (ทดสอบเรียกจริงด้วย: npm run analyze -- ping)");
}

console.log("\nไฟล์ข้อมูลอ้างอิง");
for (const name of [
  "bkk-road-corridors.json",
  "bkk-50-districts.json",
  "01-bma-road-under-warranty.csv",
  "04-bma-yota-registered-roads-2026-11.csv",
  "05-bma-district-registered-roads-2026-11.csv",
]) {
  if (existsSync(path.join(root, "src", "data", "reference", name))) ok(name);
  else bad(`ไม่พบ ${name} ใน src/data/reference/`);
}

console.log("\nOCR (ไม่บังคับ)");
const ocrUrl = (env.OCR_SERVICE_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
try {
  const response = await fetch(`${ocrUrl}/health`, { signal: AbortSignal.timeout(1500) });
  if (response.ok) ok(`OCR พร้อมที่ ${ocrUrl}`);
  else warn(`OCR ตอบกลับผิดปกติ (HTTP ${response.status}) ระบบจะให้ AI อ่านไฟล์เอง`);
} catch {
  warn(`เปิด OCR ไม่ได้ที่ ${ocrUrl} (รัน npm run ocr) ถ้าไม่เปิด ระบบจะให้ AI อ่านไฟล์เอง ซึ่งช้ากว่า`);
}

console.log(
  errors > 0
    ? `\n✗ ยังไม่พร้อม: พบปัญหา ${errors} รายการที่ต้องแก้`
    : `\n✓ พร้อมใช้งาน${warnings > 0 ? ` (มีคำเตือน ${warnings} รายการ)` : ""}`,
);
process.exit(errors > 0 ? 1 : 0);
