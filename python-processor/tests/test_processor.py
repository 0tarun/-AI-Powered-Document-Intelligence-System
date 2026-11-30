from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import fitz
import pandas as pd
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from cross_verify import cross_verify_documents
from extract import extract_document
from process import process_document
from server import app
from validate import validate_analysis_payload


class TestDocumentProcessingAndAPI(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp_dir.name)

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def _create_sample_pdf(self, name: str = "invoice.pdf") -> Path:
        path = self.tmp_path / name
        doc = fitz.open()
        page1 = doc.new_page()
        page1.insert_text((50, 50), "INVOICE #INV-1001\nSupplier: Acme Corp\nSubtotal: 100.00")
        page2 = doc.new_page()
        page2.insert_text((50, 50), "Page 2\nTax: 10.00\nTotal: 110.00 USD")
        doc.save(path)
        doc.close()
        return path

    def _create_sample_xlsx(self, name: str = "invoices.xlsx") -> Path:
        path = self.tmp_path / name
        df1 = pd.DataFrame([{"Description": "Widget A", "Qty": 2, "UnitPrice": 50.0, "Total": 100.0}])
        df2 = pd.DataFrame([{"Summary": "Total", "Amount": 110.0}])
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            df1.to_excel(writer, sheet_name="LineItems", index=False)
            df2.to_excel(writer, sheet_name="Summary", index=False)
        return path

    def _create_sample_csv(self, name: str = "data.csv") -> Path:
        path = self.tmp_path / name
        df = pd.DataFrame([{"Item": "Service Fee", "Amount": 250.0}])
        df.to_csv(path, index=False)
        return path

    def _create_sample_image(self, name: str = "scan.tiff") -> Path:
        path = self.tmp_path / name
        img = Image.new("RGB", (600, 200), color="white")
        draw = ImageDraw.Draw(img)
        draw.text((20, 40), "INVOICE INV-2026 TOTAL 500.00", fill="black")
        img.save(path)
        return path

    def test_extract_multipage_pdf(self) -> None:
        pdf_path = self._create_sample_pdf()
        res = extract_document(pdf_path)
        self.assertEqual(res["file_type"], "pdf")
        self.assertEqual(res["page_count"], 2)
        self.assertIn("INV-1001", res["full_text"])
        self.assertIn("110.00", res["full_text"])

    def test_extract_multisheet_xlsx(self) -> None:
        xlsx_path = self._create_sample_xlsx()
        res = extract_document(xlsx_path)
        self.assertEqual(res["file_type"], "xlsx")
        self.assertEqual(res["page_count"], 2)
        self.assertEqual(res["sheet_names"], ["LineItems", "Summary"])
        self.assertIn("Widget A", res["full_text"])

    def test_extract_csv(self) -> None:
        csv_path = self._create_sample_csv()
        res = extract_document(csv_path)
        self.assertEqual(res["file_type"], "csv")
        self.assertEqual(res["row_count"], 1)
        self.assertIn("Service Fee", res["full_text"])

    def test_extract_tiff_image_with_mocked_ocr(self) -> None:
        tiff_path = self._create_sample_image("scan.tiff")
        with patch("extract.pytesseract.image_to_string", return_value="INVOICE INV-2026 TOTAL 500.00"):
            res = extract_document(tiff_path)
        self.assertEqual(res["file_type"], "tiff")
        self.assertEqual(res["page_count"], 1)
        self.assertIn("INV-2026", res["full_text"])

    def test_corrupted_pdf_handled_gracefully(self) -> None:
        corrupt_path = self.tmp_path / "broken.pdf"
        corrupt_path.write_bytes(b"NOT_A_VALID_PDF_FILE_BYTES")
        res = extract_document(corrupt_path)
        self.assertTrue(res.get("corrupted"))
        self.assertEqual(res["page_count"], 0)
        self.assertIn("error", res)

    def test_unsupported_file_type_raises(self) -> None:
        bad_path = self.tmp_path / "notes.txt"
        bad_path.write_text("hello", encoding="utf-8")
        with self.assertRaises(ValueError):
            extract_document(bad_path)

    def test_validation_rules(self) -> None:
        valid_payload = {
            "document_type": "invoice",
            "title": "Acme Invoice",
            "summary": "Invoice for services.",
            "invoice_number": "INV-1001",
            "financials": {"subtotal": 100.0, "tax": 10.0, "total": 110.0, "currency": "USD"},
            "line_items": [{"description": "Service", "quantity": 2, "unit_price": 50.0, "total": 100.0}],
        }
        res_ok = validate_analysis_payload(valid_payload)
        self.assertTrue(res_ok["is_valid"])
        self.assertEqual(res_ok["status"], "passed")

        bad_payload = {
            "document_type": "invoice",
            "title": "Bad Invoice",
            "summary": "Mismatch and negative.",
            "financials": {"subtotal": 100.0, "tax": 10.0, "total": -5.0, "currency": "USD"},
            "line_items": [{"description": "Item", "quantity": 2, "unit_price": 50.0, "total": 120.0}],
        }
        res_bad = validate_analysis_payload(bad_payload)
        self.assertFalse(res_bad["is_valid"])
        self.assertEqual(res_bad["status"], "failed")
        self.assertTrue(any(e["code"] == "NEGATIVE_FINANCIAL_AMOUNT" for e in res_bad["errors"]))
        self.assertTrue(any(w["code"] == "LINE_ITEM_TOTAL_MISMATCH" for w in res_bad["warnings"]))

    def test_cross_verification_pdf_vs_excel(self) -> None:
        pdf_doc = {
            "invoice_number": "INV-500",
            "supplier_name": "Acme Corp",
            "subtotal": 100.0,
            "tax": 10.0,
            "total": 110.0,
            "currency": "USD",
            "line_items": [{"description": "A"}],
        }
        excel_doc_match = dict(pdf_doc)
        res_match = cross_verify_documents(pdf_doc, excel_doc_match)
        self.assertTrue(res_match["is_match"])
        self.assertEqual(res_match["match_ratio"], 1.0)

        excel_doc_diff = {**pdf_doc, "total": 125.0}
        res_diff = cross_verify_documents(pdf_doc, excel_doc_diff)
        self.assertFalse(res_diff["is_match"])
        self.assertEqual(res_diff["discrepancies"][0]["field"], "total")

    def test_process_pipeline_with_mocked_ai(self) -> None:
        pdf_path = self._create_sample_pdf()
        mock_ai = {
            "model": "gemini-3.8-flash",
            "truncated": False,
            "analysis": {
                "document_type": "invoice",
                "title": "Acme Invoice INV-1001",
                "summary": "Invoice from Acme Corp.",
                "language": "en",
                "invoice_number": "INV-1001",
                "invoice_date": "2026-11-30",
                "supplier_name": "Acme Corp",
                "customer_name": "Client Co",
                "key_fields": [],
                "entities": ["Acme Corp"],
                "line_items": [{"description": "Service", "quantity": 1, "unit_price": 100.0, "total": 100.0}],
                "financials": {"subtotal": 100.0, "tax": 10.0, "total": 110.0, "currency": "USD"},
                "anomalies_or_notes": [],
            },
        }
        with patch("process.analyze_text", return_value=mock_ai):
            result = process_document(str(pdf_path), index_to_pinecone=False)

        self.assertTrue(result["validation"]["is_valid"])
        self.assertIn("analyze", result["timings_ms"])
        self.assertIn("extract", result["timings_ms"])
        self.assertEqual(result["analysis"]["invoice_number"], "INV-1001")

    def test_fastapi_endpoints(self) -> None:
        with TestClient(app) as client:
            health = client.get("/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.json()["status"], "ok")

            missing = client.post("/extract", json={"file_path": str(self.tmp_path / "nope.pdf")})
            self.assertEqual(missing.status_code, 404)

            cv = client.post(
                "/cross-verify",
                json={
                    "source": {"invoice_number": "INV-1", "total": 100.0},
                    "target": {"invoice_number": "INV-1", "total": 100.0},
                },
            )
            self.assertEqual(cv.status_code, 200)
            self.assertTrue(cv.json()["is_match"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
