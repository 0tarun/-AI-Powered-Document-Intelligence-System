from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import fitz  # PyMuPDF
import pandas as pd
from PIL import Image
import pytesseract


def _configure_tesseract() -> None:
    """Windows-এ সাধারণ Tesseract পাথ থাকলে সেট করে।"""
    tesseract_cmd = os.getenv("TESSERACT_CMD")
    if tesseract_cmd and Path(tesseract_cmd).exists():
        pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
        return

    default_win_path = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if default_win_path.exists():
        pytesseract.pytesseract.tesseract_cmd = str(default_win_path)


def _ocr_image(image: Image.Image) -> str:
    _configure_tesseract()
    lang = os.getenv("OCR_LANG", "eng")
    text = pytesseract.image_to_string(image, lang=lang)
    return text.strip()


def extract_from_pdf(file_path: Path) -> dict[str, Any]:
    doc = fitz.open(file_path)
    pages: list[dict[str, Any]] = []
    full_text_parts: list[str] = []
    ocr_pages_count = 0

    try:
        for page_index in range(len(doc)):
            page = doc[page_index]
            page_num = page_index + 1
            text = (page.get_text("text") or "").strip()
            extraction_method = "pymupdf"

            # পেজে খুব কম বা কোনো টেক্সট না থাকলে OCR ফলব্যাক
            if len(text) < 20:
                pix = page.get_pixmap(dpi=200)
                img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                ocr_text = _ocr_image(img)
                if ocr_text:
                    text = ocr_text
                    extraction_method = "ocr_fallback"
                    ocr_pages_count += 1

            pages.append({
                "page": page_num,
                "text": text,
                "char_count": len(text),
                "method": extraction_method,
            })
            full_text_parts.append(f"--- Page {page_num} ---\n{text}")
    finally:
        doc.close()

    full_text = "\n\n".join(full_text_parts).strip()
    return {
        "file_type": "pdf",
        "page_count": len(pages),
        "ocr_pages_count": ocr_pages_count,
        "pages": pages,
        "full_text": full_text,
        "char_count": len(full_text),
    }


def extract_from_image(file_path: Path, file_type: str) -> dict[str, Any]:
    with Image.open(file_path) as img:
        rgb_img = img.convert("RGB")
        text = _ocr_image(rgb_img)
        width, height = rgb_img.size

    return {
        "file_type": file_type,
        "page_count": 1,
        "ocr_pages_count": 1,
        "dimensions": {"width": width, "height": height},
        "pages": [{
            "page": 1,
            "text": text,
            "char_count": len(text),
            "method": "tesseract_ocr",
        }],
        "full_text": text,
        "char_count": len(text),
    }


def extract_from_csv(file_path: Path) -> dict[str, Any]:
    df = pd.read_csv(file_path)
    text = df.to_string(index=False).strip()
    return {
        "file_type": "csv",
        "page_count": 1,
        "row_count": len(df),
        "columns": list(df.columns),
        "pages": [{
            "page": 1,
            "text": text,
            "char_count": len(text),
            "method": "pandas_csv",
        }],
        "full_text": text,
        "char_count": len(text),
    }


def extract_from_xlsx(file_path: Path) -> dict[str, Any]:
    sheets = pd.read_excel(file_path, sheet_name=None)
    pages: list[dict[str, Any]] = []
    parts: list[str] = []

    for idx, (sheet_name, df) in enumerate(sheets.items(), start=1):
        sheet_text = df.to_string(index=False).strip()
        pages.append({
            "page": idx,
            "sheet_name": str(sheet_name),
            "row_count": len(df),
            "columns": [str(c) for c in df.columns],
            "text": sheet_text,
            "char_count": len(sheet_text),
            "method": "pandas_excel",
        })
        parts.append(f"--- Sheet {idx}: {sheet_name} ---\n{sheet_text}")

    full_text = "\n\n".join(parts).strip()
    return {
        "file_type": "xlsx",
        "page_count": len(pages),
        "sheet_names": [str(name) for name in sheets.keys()],
        "pages": pages,
        "full_text": full_text,
        "char_count": len(full_text),
    }


def extract_document(file_path: str | Path, file_type: str | None = None) -> dict[str, Any]:
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"File not found: {path}")

    ext = (file_type or path.suffix.lstrip(".")).lower().strip()

    if ext == "pdf":
        return extract_from_pdf(path)
    if ext in {"png", "jpg", "jpeg", "webp"}:
        return extract_from_image(path, ext)
    if ext == "csv":
        return extract_from_csv(path)
    if ext in {"xlsx", "xls"}:
        return extract_from_xlsx(path)

    raise ValueError(f"Unsupported file type for extraction: '{ext}'")


if __name__ == "__main__":
    import json
    import sys

    if len(sys.argv) < 2:
        print("Usage: python extract.py <path_to_file> [file_type]")
        sys.exit(1)

    target_file = sys.argv[1]
    explicit_type = sys.argv[2] if len(sys.argv) > 2 else None
    result = extract_document(target_file, explicit_type)
    print(json.dumps({
        "file_type": result["file_type"],
        "page_count": result["page_count"],
        "char_count": result["char_count"],
        "preview": result["full_text"][:500],
    }, ensure_ascii=False, indent=2))