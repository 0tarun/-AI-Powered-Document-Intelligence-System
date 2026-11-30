from __future__ import annotations

import json
import sys
import tempfile
import time
from pathlib import Path
from typing import Any
from unittest.mock import patch

import fitz
import pandas as pd
from PIL import Image, ImageDraw

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from extract import extract_document
from validate import validate_analysis_payload


def build_labeled_dataset(base_dir: Path) -> list[dict[str, Any]]:
    dataset: list[dict[str, Any]] = []

    # 1. Digital multi-page PDF
    pdf1 = base_dir / "inv_001.pdf"
    doc = fitz.open()
    p1 = doc.new_page()
    p1.insert_text((50, 50), "INVOICE INV-001\nSupplier: Alpha Tech\nCustomer: Beta LLC\nSubtotal: 200.00")
    p2 = doc.new_page()
    p2.insert_text((50, 50), "Tax: 20.00\nTotal: 220.00 USD")
    doc.save(pdf1)
    doc.close()
    dataset.append({
        "name": "inv_001.pdf",
        "path": pdf1,
        "expected_tokens": ["INV-001", "Alpha Tech", "220.00"],
        "expected_valid": True,
        "expect_corrupted": False,
        "mock_analysis": {
            "document_type": "invoice",
            "title": "Invoice INV-001",
            "summary": "Alpha Tech invoice.",
            "invoice_number": "INV-001",
            "supplier_name": "Alpha Tech",
            "customer_name": "Beta LLC",
            "financials": {"subtotal": 200.0, "tax": 20.0, "total": 220.0, "currency": "USD"},
            "line_items": [{"description": "Cloud Hosting", "quantity": 2, "unit_price": 100.0, "total": 200.0}],
        },
    })

    # 2. Multi-sheet XLSX
    xlsx1 = base_dir / "inv_002.xlsx"
    df_items = pd.DataFrame([{"Description": "Consulting", "Qty": 5, "UnitPrice": 100.0, "Total": 500.0}])
    df_meta = pd.DataFrame([{"Invoice": "INV-002", "Total": 550.0}])
    with pd.ExcelWriter(xlsx1, engine="openpyxl") as w:
        df_items.to_excel(w, sheet_name="Items", index=False)
        df_meta.to_excel(w, sheet_name="Meta", index=False)
    dataset.append({
        "name": "inv_002.xlsx",
        "path": xlsx1,
        "expected_tokens": ["INV-002", "Consulting", "550.0"],
        "expected_valid": True,
        "expect_corrupted": False,
        "mock_analysis": {
            "document_type": "invoice",
            "title": "Invoice INV-002",
            "summary": "Consulting spreadsheet.",
            "invoice_number": "INV-002",
            "financials": {"subtotal": 500.0, "tax": 50.0, "total": 550.0, "currency": "USD"},
            "line_items": [{"description": "Consulting", "quantity": 5, "unit_price": 100.0, "total": 500.0}],
        },
    })

    # 3. CSV
    csv1 = base_dir / "inv_003.csv"
    pd.DataFrame([{"Invoice": "INV-003", "Supplier": "Gamma Ltd", "Total": 90.0}]).to_csv(csv1, index=False)
    dataset.append({
        "name": "inv_003.csv",
        "path": csv1,
        "expected_tokens": ["INV-003", "Gamma Ltd", "90.0"],
        "expected_valid": True,
        "expect_corrupted": False,
        "mock_analysis": {
            "document_type": "invoice",
            "title": "Invoice INV-003",
            "summary": "Gamma Ltd CSV.",
            "invoice_number": "INV-003",
            "supplier_name": "Gamma Ltd",
            "financials": {"subtotal": 90.0, "tax": 0.0, "total": 90.0, "currency": "USD"},
            "line_items": [{"description": "License", "quantity": 1, "unit_price": 90.0, "total": 90.0}],
        },
    })

    # 4. Image (TIFF)
    tiff1 = base_dir / "inv_004.tiff"
    img = Image.new("RGB", (500, 150), "white")
    ImageDraw.Draw(img).text((20, 40), "INV-004 TOTAL 300.00", fill="black")
    img.save(tiff1)
    dataset.append({
        "name": "inv_004.tiff",
        "path": tiff1,
        "expected_tokens": ["INV-004", "300.00"],
        "expected_valid": True,
        "expect_corrupted": False,
        "mock_ocr": "INV-004 TOTAL 300.00",
        "mock_analysis": {
            "document_type": "invoice",
            "title": "Invoice INV-004",
            "summary": "Scanned TIFF invoice.",
            "invoice_number": "INV-004",
            "financials": {"subtotal": 300.0, "tax": 0.0, "total": 300.0, "currency": "USD"},
            "line_items": [{"description": "Hardware", "quantity": 1, "unit_price": 300.0, "total": 300.0}],
        },
    })

    # 5. Corrupted PDF (failure scenario)
    bad_pdf = base_dir / "corrupted_005.pdf"
    bad_pdf.write_bytes(b"CORRUPT_HEADER_0000")
    dataset.append({
        "name": "corrupted_005.pdf",
        "path": bad_pdf,
        "expected_tokens": [],
        "expected_valid": False,
        "expect_corrupted": True,
        "mock_analysis": None,
    })

    return dataset


def run_evaluation() -> dict[str, Any]:
    with tempfile.TemporaryDirectory() as tmp:
        dataset = build_labeled_dataset(Path(tmp))
        records: list[dict[str, Any]] = []
        total_time_ms = 0.0
        success_count = 0
        failure_count = 0
        token_hits = 0
        token_total = 0

        for item in dataset:
            t0 = time.perf_counter()
            if "mock_ocr" in item:
                with patch("extract.pytesseract.image_to_string", return_value=item["mock_ocr"]):
                    extracted = extract_document(item["path"])
            else:
                extracted = extract_document(item["path"])
            elapsed_ms = (time.perf_counter() - t0) * 1000
            total_time_ms += elapsed_ms

            is_corrupted = bool(extracted.get("corrupted"))
            full_text = extracted.get("full_text", "")

            for tok in item["expected_tokens"]:
                token_total += 1
                if tok in full_text:
                    token_hits += 1

            validation_ok = False
            if not is_corrupted and item["mock_analysis"]:
                val = validate_analysis_payload(item["mock_analysis"])
                validation_ok = bool(val["is_valid"])

            succeeded = (not is_corrupted) and (validation_ok == item["expected_valid"])
            if is_corrupted:
                failure_count += 1
            elif succeeded:
                success_count += 1
            else:
                failure_count += 1

            records.append({
                "file": item["name"],
                "corrupted": is_corrupted,
                "validation_passed": validation_ok,
                "processing_ms": round(elapsed_ms, 2),
            })

        total_docs = len(dataset)
        metrics = {
            "total_documents": total_docs,
            "success_count": success_count,
            "failure_count": failure_count,
            "success_rate_pct": round((success_count / total_docs) * 100, 2),
            "failure_rate_pct": round((failure_count / total_docs) * 100, 2),
            "extraction_token_accuracy_pct": round((token_hits / token_total) * 100, 2) if token_total else 0.0,
            "avg_processing_ms": round(total_time_ms / total_docs, 2),
            "total_processing_ms": round(total_time_ms, 2),
            "details": records,
        }
        return metrics


if __name__ == "__main__":
    results = run_evaluation()
    print(json.dumps(results, indent=2))
