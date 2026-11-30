from __future__ import annotations

import json
import os
import sys
import time
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel, Field

from extract import extract_document

load_dotenv()

DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"
FALLBACK_MODELS = [
    "gemini-3.8-flash",
    "gemini-3.8-flash-lite",
    "gemini-2.5-flash-lite",
]


class KeyField(BaseModel):
    name: str
    value: str
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)


class LineItem(BaseModel):
    description: str
    quantity: float | None = None
    unit_price: float | None = None
    total: float | None = None


class FinancialSummary(BaseModel):
    subtotal: float | None = None
    tax: float | None = None
    total: float | None = None
    currency: str | None = None


class DocumentAnalysis(BaseModel):
    document_type: str = Field(
        description="e.g. invoice, receipt, contract, report, spreadsheet, resume, other"
    )
    title: str = Field(description="Concise document title or subject")
    summary: str = Field(description="Clear 2-4 sentence summary of the document")
    language: str = Field(default="en", description="Primary language code or name")
    invoice_number: str | None = Field(default=None, description="Invoice or receipt ID if present")
    invoice_date: str | None = Field(default=None, description="ISO date YYYY-MM-DD if present")
    supplier_name: str | None = Field(default=None, description="Vendor or supplier organization name")
    customer_name: str | None = Field(default=None, description="Customer or billed-to name")
    key_fields: list[KeyField] = Field(default_factory=list)
    entities: list[str] = Field(
        default_factory=list,
        description="Organizations, people, dates, IDs, or locations",
    )
    line_items: list[LineItem] = Field(default_factory=list)
    financials: FinancialSummary = Field(default_factory=FinancialSummary)
    anomalies_or_notes: list[str] = Field(default_factory=list)


def _prepare_text_window(text: str, max_chars: int = 60000) -> tuple[str, bool]:
    """For very large (e.g. 1000-page) documents, preserve both header and trailing summary pages."""
    if len(text) <= max_chars:
        return text, False
    head_len = int(max_chars * 0.65)
    tail_len = max_chars - head_len - 80
    clipped = (
        text[:head_len]
        + "\n\n... [MIDDLE CONTENT TRUNCATED FOR LENGTH] ...\n\n"
        + text[-tail_len:]
    )
    return clipped, True


def analyze_text(
    text: str,
    metadata: dict[str, Any] | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set in environment or .env")

    primary_model = model or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL
    models_to_try = list(dict.fromkeys([primary_model, *FALLBACK_MODELS]))
    client = genai.Client(api_key=api_key)

    clipped_text, was_clipped = _prepare_text_window(text, max_chars=60000)

    meta_block = json.dumps(metadata or {}, ensure_ascii=False)
    prompt = (
        "You are an AI Document Intelligence analyst.\n"
        "Analyze the following extracted document content and return accurate structured data.\n"
        "Extract invoice_number, invoice_date (YYYY-MM-DD), supplier_name, customer_name, "
        "financials (subtotal, tax, total, currency), and line_items when present.\n"
        "If a field or financial number is not present or uncertain, do NOT invent or guess—leave it null or empty.\n\n"
        f"Document Metadata: {meta_block}\n"
        f"Truncated for length: {was_clipped}\n\n"
        "Document Content:\n"
        f"{clipped_text}"
    )

    last_err: Exception | None = None

    for candidate_model in models_to_try:
        for attempt in range(3):
            try:
                response = client.models.generate_content(
                    model=candidate_model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=DocumentAnalysis,
                        temperature=0.1,
                    ),
                )
                parsed = json.loads(response.text)
                return {
                    "model": candidate_model,
                    "truncated": was_clipped,
                    "analysis": parsed,
                }
            except APIError as err:
                last_err = err
                status_code = getattr(err, "code", None)
                if status_code == 404:
                    break
                if status_code in (429, 503) and attempt < 2:
                    time.sleep(2 ** (attempt + 1))
                    continue
                break
            except Exception as err:
                last_err = err
                if attempt < 2:
                    time.sleep(2 ** (attempt + 1))
                    continue
                break

    if last_err is not None:
        raise last_err
    raise RuntimeError("All Gemini models failed without an explicit exception.")


def analyze_document(
    file_path: str,
    file_type: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    extracted = extract_document(file_path, file_type)
    full_text = extracted.get("full_text", "").strip()
    model_name = model or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL

    if not full_text:
        return {
            "model": model_name,
            "truncated": False,
            "analysis": {
                "document_type": "empty_or_unreadable",
                "title": file_path,
                "summary": "No extractable text was found in the document.",
                "language": "unknown",
                "invoice_number": None,
                "invoice_date": None,
                "supplier_name": None,
                "customer_name": None,
                "key_fields": [],
                "entities": [],
                "line_items": [],
                "financials": {
                    "subtotal": None,
                    "tax": None,
                    "total": None,
                    "currency": None,
                },
                "anomalies_or_notes": ["Extracted text is empty."],
            },
            "extraction_summary": {
                "file_type": extracted.get("file_type"),
                "page_count": extracted.get("page_count"),
                "char_count": extracted.get("char_count", 0),
            },
        }

    meta = {
        "file_type": extracted.get("file_type"),
        "page_count": extracted.get("page_count"),
        "char_count": extracted.get("char_count"),
    }
    result = analyze_text(full_text, metadata=meta, model=model_name)
    result["extraction_summary"] = meta
    return result


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python analyze.py <path_to_file> [file_type]")
        sys.exit(1)
    out = analyze_document(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    print(json.dumps(out, ensure_ascii=False, indent=2))
