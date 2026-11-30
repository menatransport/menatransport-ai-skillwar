#!/usr/bin/env python3
"""
OpenThai 2.2 Local CPU OCR Engine & Microservice (Pre-built Helper for Hackathon)
Model: iapp/OpenThai2.2-OCR-Text-20261127 (Apache-2.0, ~8 MB ONNX, CPU-only)

รองรับ 2 โหมดในไฟล์เดียว:
1. โหมดทดสอบผ่านบรรทัดคำสั่ง (CLI):
   .venv/bin/python openthai_ocr.py ../downloaded-official-data/official-pdfs/01-bma-budget-2569-drainage-tunnel.pdf --pages 1-2

2. โหมดเปิดเป็น Local API ให้เว็บ Next.js (localhost:3000) เรียกใช้สดๆ ในเครื่อง:
   .venv/bin/python openthai_ocr.py --serve --port 8080
   -> POST http://127.0.0.1:8080/ocr  (รับ JSON {"fileBase64": "...", "mimeType": "application/pdf", "maxPages": 5})
"""

import argparse
import base64
import io
import json
import sys
import time
from pathlib import Path
from typing import Any

# ป้องกันกรณีเครื่องผู้ใช้มีตัวแปร PYTHONPATH ของ Python คนละเวอร์ชันปนเข้ามา
_py_ver_tag = f"python{sys.version_info.major}.{sys.version_info.minor}"
# Windows venv ใช้ .venv\Lib\site-packages (ไม่มีเลขเวอร์ชันใน path) จึงต้องเก็บ path ที่อยู่ใต้ sys.prefix ไว้ด้วย
_own_prefix = str(Path(sys.prefix).resolve()).lower()
sys.path = [
    p for p in sys.path
    if ("site-packages" not in p) or (_py_ver_tag in p) or str(Path(p).resolve()).lower().startswith(_own_prefix)
]

import numpy as np
import pypdfium2 as pdfium
from PIL import Image

BASE_DIR = Path(__file__).resolve().parent
MODEL_DIR = BASE_DIR / "models" / "OpenThai2.2-OCR-Text"

if str(MODEL_DIR) not in sys.path:
    sys.path.insert(0, str(MODEL_DIR))

from runtime.line_engine import LineOCR  # noqa: E402

THAI_TO_ARABIC_TRANS = str.maketrans("๐๑๒๓๔๕๖๗๘๙", "0123456789")

_OCR_INSTANCE: LineOCR | None = None


def get_ocr(threads: int = 2) -> LineOCR:
    global _OCR_INSTANCE
    if _OCR_INSTANCE is None:
        _OCR_INSTANCE = LineOCR(str(MODEL_DIR), threads=threads)
    return _OCR_INSTANCE


def normalize_thai_digits(text: str) -> str:
    return text.translate(THAI_TO_ARABIC_TRANS)


def parse_page_spec(spec: str | None, total_pages: int, max_pages: int = 5) -> list[int]:
    """คืนเลขหน้าแบบ 0-indexed"""
    if not spec:
        return list(range(min(total_pages, max_pages)))
    pages: list[int] = []
    for part in spec.split(","):
        part = part.strip()
        if "-" in part:
            s, e = part.split("-", 1)
            start = max(1, int(s))
            end = min(total_pages, int(e))
            pages.extend(range(start - 1, end))
        else:
            p = int(part)
            if 1 <= p <= total_pages:
                pages.append(p - 1)
    return sorted(set(pages))


def ocr_pil_image(img: Image.Image, page_num: int = 1, threads: int = 2) -> dict[str, Any]:
    ocr = get_ocr(threads=threads)
    t0 = time.perf_counter()
    res = ocr.read(img.convert("RGB"))
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)

    lines = res.get("lines", [])
    confs = [float(line.get("confidence", 0.0)) for line in lines]
    avg_conf = round((sum(confs) / len(confs)) * 100, 2) if confs else 0.0
    raw_text = res.get("text", "")

    return {
        "page": page_num,
        "durationMs": elapsed_ms,
        "lineCount": len(lines),
        "avgConfidencePct": avg_conf,
        "textRaw": raw_text,
        "textNormalizedDigits": normalize_thai_digits(raw_text),
    }


def extract_document_bytes(
    raw_bytes: bytes,
    mime_type: str = "application/pdf",
    page_spec: str | None = None,
    max_pages: int = 5,
    pdf_scale: float = 2.5,
    threads: int = 2,
) -> dict[str, Any]:
    t_total = time.perf_counter()
    is_pdf = "pdf" in mime_type.lower() or raw_bytes[:4] == b"%PDF"

    page_results: list[dict[str, Any]] = []
    total_pages_in_doc = 1

    if is_pdf:
        pdf = pdfium.PdfDocument(raw_bytes)
        total_pages_in_doc = len(pdf)
        target_indices = parse_page_spec(page_spec, total_pages_in_doc, max_pages=max_pages)
        for idx in target_indices:
            page = pdf[idx]
            pil_img = page.render(scale=pdf_scale).to_pil()
            page_results.append(ocr_pil_image(pil_img, page_num=idx + 1, threads=threads))
    else:
        pil_img = Image.open(io.BytesIO(raw_bytes))
        page_results.append(ocr_pil_image(pil_img, page_num=1, threads=threads))

    total_ms = round((time.perf_counter() - t_total) * 1000, 1)
    combined_raw = "\n\n--- [หน้าถัดไป] ---\n\n".join(p["textRaw"] for p in page_results if p["textRaw"].strip())
    combined_norm = normalize_thai_digits(combined_raw)
    all_confs = [p["avgConfidencePct"] for p in page_results if p["lineCount"] > 0]
    doc_conf = round(sum(all_confs) / len(all_confs), 2) if all_confs else 0.0

    return {
        "engine": "OpenThai2.2-OCR-Text-20261127 (CPU ONNX 8MB)",
        "isPdf": is_pdf,
        "totalPagesInDocument": total_pages_in_doc,
        "pagesProcessed": len(page_results),
        "totalDurationMs": total_ms,
        "avgConfidencePct": doc_conf,
        "fullTextRaw": combined_raw,
        "fullTextNormalizedDigits": combined_norm,
        "pages": page_results,
    }


def build_fastapi_app():
    from fastapi import FastAPI, File, Form, UploadFile
    from fastapi.middleware.cors import CORSMiddleware
    from pydantic import BaseModel

    app = FastAPI(title="OpenThai 2.2 Local CPU OCR Service", version="2.2.1")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    class Base64OcrRequest(BaseModel):
        fileBase64: str
        mimeType: str = "application/pdf"
        maxPages: int = 5
        pages: str | None = None

    @app.on_event("startup")
    def _warmup():
        # โหลดโมเดลเข้า RAM รอไว้ตั้งแต่วินาทีแรก พอยิงจริงจะเร็วระดับ 0.3 วินาทีทันที
        dummy = Image.fromarray(np.full((64, 256, 3), 255, dtype=np.uint8))
        get_ocr(threads=2).read(dummy)

    @app.get("/health")
    def health():
        return {"ok": True, "engine": "OpenThai2.2-OCR-Text-20261127", "modelDir": str(MODEL_DIR)}

    @app.post("/ocr")
    def ocr_base64(req: Base64OcrRequest):
        b64 = req.fileBase64
        if "," in b64 and b64.strip().startswith("data:"):
            b64 = b64.split(",", 1)[1]
        raw = base64.b64decode(b64)
        return extract_document_bytes(
            raw_bytes=raw,
            mime_type=req.mimeType,
            page_spec=req.pages,
            max_pages=req.maxPages,
        )

    @app.post("/ocr-upload")
    async def ocr_upload(file: UploadFile = File(...), maxPages: int = Form(5)):
        raw = await file.read()
        return extract_document_bytes(
            raw_bytes=raw,
            mime_type=file.content_type or "application/pdf",
            max_pages=maxPages,
        )

    return app


def main():
    parser = argparse.ArgumentParser(description="OpenThai 2.2 CPU OCR CLI & Microservice")
    parser.add_argument("input_path", nargs="?", help="Path ไปยังไฟล์ PDF หรือรูปภาพ (.png/.jpg)")
    parser.add_argument("--pages", default=None, help="ระบุหน้า PDF เช่น '1' หรือ '1-3' หรือ '19,25'")
    parser.add_argument("--max-pages", type=int, default=3, help="จำนวนหน้าสูงสุดที่จะอ่านต่อไฟล์")
    parser.add_argument("--json", action="store_true", help="พิมพ์ผลลัพธ์เป็น JSON")
    parser.add_argument("--serve", action="store_true", help="รันเป็น Local HTTP Server ให้ Next.js เรียกใช้")
    parser.add_argument("--port", type=int, default=8080, help="พอร์ตสำหรับโหมด --serve (ค่าเริ่มต้น 8080)")
    args = parser.parse_args()

    if args.serve:
        import uvicorn
        app = build_fastapi_app()
        uvicorn.run(app, host="127.0.0.1", port=args.port)
        return

    if not args.input_path:
        parser.error("กรุณาระบุไฟล์ PDF/รูปภาพ หรือใช้ --serve เพื่อเปิด API")

    target = Path(args.input_path).expanduser().resolve()
    if not target.exists():
        sys.exit(f"ไม่พบไฟล์: {target}")

    # Warmup 1 ครั้งเพื่อวัดความเร็วใช้งานจริงหลังโหลดโมเดลเข้าหน่วยความจำ
    dummy = Image.fromarray(np.full((64, 256, 3), 255, dtype=np.uint8))
    get_ocr(threads=2).read(dummy)

    mime = "application/pdf" if target.suffix.lower() == ".pdf" else f"image/{target.suffix.lstrip('.').lower()}"
    result = extract_document_bytes(
        raw_bytes=target.read_bytes(),
        mime_type=mime,
        page_spec=args.pages,
        max_pages=args.max_pages,
    )

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"Engine         : {result['engine']}")
        print(f"File           : {target.name} (ทั้งหมด {result['totalPagesInDocument']} หน้า | อ่าน {result['pagesProcessed']} หน้า)")
        print(f"Total Time     : {result['totalDurationMs']} ms | ความมั่นใจเฉลี่ย: {result['avgConfidencePct']}%")
        print("=" * 72)
        for p in result["pages"]:
            print(f"[หน้าที่ {p['page']} | ใช้เวลา OCR {p['durationMs']} ms | {p['lineCount']} บรรทัด | ความมั่นใจ {p['avgConfidencePct']}%]")
            print(p["textNormalizedDigits"])
            print("-" * 72)


if __name__ == "__main__":
    main()
