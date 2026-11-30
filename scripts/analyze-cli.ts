/**
 * Command line test for the analysis pipeline. It reads .env.local like the web app does.
 *
 *   npm run analyze -- ping                          check the AI key and model with one tiny call
 *   npm run analyze -- demo-files/test-case1-warranty-clash-donmueang.pdf
 *   npm run analyze -- --text "ประกาศขุดวางท่อ ถนนสุขุมวิท ..."
 *   npm run analyze -- --sample 1                    one of the three text samples of the demo file
 *   add --json to print the full result
 *
 * Nothing here is saved to the case history.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { z } from "zod";
import { callAi, getAiConfigStatus, resolveAiConfig } from "@/lib/ai/client";
import { runPipeline } from "@/lib/ai/orchestrator";
import { checkOcrHealth } from "@/lib/ai/ocr";
import type { SupportedMimeType } from "@/types/contract";

loadEnvConfig(process.cwd());

const MIME_BY_EXTENSION: Record<string, SupportedMimeType> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function usage(): never {
  console.log("วิธีใช้:\n  npm run analyze -- ping\n  npm run analyze -- <ไฟล์.pdf|.png|.jpg>\n  npm run analyze -- --text \"ข้อความ\"\n  npm run analyze -- --sample 1|2|3\n  เพิ่ม --json เพื่อดูผลลัพธ์เต็ม");
  process.exit(2);
}

async function ping(): Promise<number> {
  const config = resolveAiConfig();
  const status = getAiConfigStatus();
  console.log(`ผู้ให้บริการ: ${config.provider} | โมเดลหลัก: ${config.model} | โมเดลสำรอง: ${config.fallbackModel} | timeout ${config.timeoutMs} ms`);
  if (!status.configured) {
    console.log(`✗ ยังไม่ได้ตั้งค่า: ${status.missingEnvVars.join(", ") || "ผู้ให้บริการไม่รองรับ"} (ใส่ในไฟล์ .env.local)`);
    return 1;
  }
  const started = Date.now();
  const result = await callAi({
    system: "Answer with JSON only.",
    prompt: "Return ok as true and echo as the Thai word สวัสดี.",
    schema: z.object({ ok: z.boolean(), echo: z.string() }),
    thinking: "low",
  });
  if (!result.ok) {
    console.log(`✗ เรียก AI ไม่สำเร็จ (${result.kind}) ลอง ${result.attempts} ครั้ง\n  ${result.errorMessageTh}\n  รายละเอียด: ${result.detail}`);
    return 1;
  }
  console.log(`✓ เรียก AI สำเร็จ โมเดล ${result.model} ใช้เวลา ${Date.now() - started} ms ตอบ ${JSON.stringify(result.data)}`);
  return 0;
}

async function analyze(args: string[]): Promise<number> {
  const asJson = args.includes("--json");
  const rest = args.filter((a) => a !== "--json");

  let input: { text?: string; file?: { mimeType: SupportedMimeType; base64: string } };
  const textIndex = rest.indexOf("--text");
  const sampleIndex = rest.indexOf("--sample");
  if (textIndex >= 0) {
    input = { text: rest[textIndex + 1] ?? "" };
  } else if (sampleIndex >= 0) {
    const md = readFileSync(path.join(process.cwd(), "plan-A-roadwork-conflict/demo-test-inputs-planA.md"), "utf8");
    const samples = [...md.matchAll(/```text\n([\s\S]*?)```/g)].map((m) => m[1]);
    const n = Number(rest[sampleIndex + 1]);
    if (!Number.isInteger(n) || n < 1 || n > samples.length) usage();
    input = { text: samples[n - 1] };
  } else {
    const filePath = rest[0];
    if (!filePath) usage();
    const mimeType = MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()];
    if (!mimeType) {
      console.log("ชนิดไฟล์ไม่รองรับ (ใช้ PDF, PNG, JPEG หรือ WebP)");
      return 2;
    }
    input = { file: { mimeType, base64: readFileSync(filePath).toString("base64") } };
  }

  const ocr = await checkOcrHealth();
  console.log(`OCR: ${ocr.status === "ready" ? "พร้อม" : "ไม่พร้อม (ถ้าส่งไฟล์ ระบบจะให้ AI อ่านเอง)"} | AI: ${resolveAiConfig().model}`);

  const started = Date.now();
  const outcome = await runPipeline(input);
  console.log(`\nใช้เวลาทั้งหมด ${Date.now() - started} ms\nPipeline trace:`);
  for (const t of outcome.pipelineTrace) {
    console.log(`  ${t.status.padEnd(9)} ${t.stage.padEnd(36)} ${String(t.durationMs).padStart(6)} ms  ${t.message ?? ""}`);
  }

  if (!outcome.ok) {
    console.log(`\n✗ ${outcome.errorCode}: ${outcome.message}`);
    return 1;
  }
  const r = outcome.result;
  if (asJson) {
    console.log(JSON.stringify(r, null, 2));
    return 0;
  }
  if (!r.isRelevant) {
    console.log(`\nไม่เกี่ยวข้อง: ${r.notRelevantMessage}`);
    return 0;
  }
  console.log(`\nระดับ: ${r.conflictLevel} (คะแนน ${r.conflictScore}) | ความมั่นใจพิกัด ${r.extractionConfidence}%`);
  console.log(`ถนน: ${r.roadLocation.canonicalRoadId ?? "-"} | ฝั่ง ${r.roadLocation.roadSide} | กม. ${r.planKmStart ?? "-"} ถึง ${r.planKmEnd ?? "-"}`);
  console.log(`หน่วยงาน: ${r.agency} (${r.agencyGroup})`);
  for (const c of r.conflicts) {
    console.log(`  - ${c.otherProjectId} | ทับซ้อน ${c.overlapMeters} ม. | ห่าง ${c.gapMonths ?? "?"} เดือน | ${c.sideRelation} | ${c.ruleApplied}${c.bottleneckWarning ? ` | ${c.bottleneckWarning}` : ""}`);
  }
  console.log(`งบที่ประหยัดได้: ${r.savingsEstimateTHB.toLocaleString("en-US")} บาท${r.savingsInputs ? ` (${JSON.stringify(r.savingsInputs)})` : ""}`);
  if (r.jurisdictionAlert) console.log(`แจ้งเตือนเขตทาง: ${r.jurisdictionAlert}`);
  if (r.pttMarkingRequired) console.log("ต้องให้วิศวกร ปตท. ชี้แนวท่อก๊าซก่อนขุด");
  if (r.clarificationRequestText) console.log(`ขอข้อมูลเพิ่ม: ${r.clarificationRequestText}`);
  if (r.jointTrenchingOrderText) console.log(`\n--- ร่างหนังสือ ---\n${r.jointTrenchingOrderText}`);
  return 0;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if (args.length === 0) usage();
  return args[0] === "ping" ? ping() : analyze(args);
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error("ผิดพลาดที่ไม่คาดคิด:", error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
