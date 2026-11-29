from pathlib import Path

code = '''from __future__ import annotations

import json
import os
import sys
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from extract import extract_document

load_dotenv()


class KeyField(BaseModel):
    name: str
    value: str
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)


class LineItem(BaseModel):
    description: str
    quantity: float | None = None
    unit_price: float | None = None
    total: float | None = None


class DocumentAnalysis(BaseModel):
    document_type: str = Field(
        description="e.g. invoice, receipt, contract, report, spreadsheet, resume, other"
    )
    title: str = Field(description="Concise document title or subject")
    summary: str = Field(description="Clear 2-4 sentence summary of the document")
    language: str = Field(default="en", description="Primary language code or name")
    key_fields: list[KeyField] = Field(default_factory=list)
    entities: list[str] = Field(
        default_factory=list,
        description="Organizations, people, dates, IDs, or locations",
    )
    line_items: list[LineItem] = Field(default_factory=list)
    financials: dict[str, float | str | None] = Field(
        default_factory=dict,
        description="e.g. subtotal, tax, total, currency",
    )
    anomalies_or_notes: list[str] = Field(default_factory=list)


def analyze_text(
    text: str,
    metadata: dict[str, Any] | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set in environment or .env")

    model_name = model or os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    client = genai.Client(api_key=api_key)

    max_chars = 60000
    clipped_text = text[:max_chars]
    was_clipped = len(text) > max_chars

    meta_block = json.dumps(metadata or {}, ensure_ascii=False)
    prompt = f"""You are an AI Document Intelligence analyst.
Analyze the following extracted document content and return accurate structured data.
If a field or financial number is not present in the text, do not guess—leave it null or empty.

Document Metadata: {meta_block}
Truncated for length: {was_clipped}

Document Content:
\"\"\"{clipped_text}\"\"\"
"""

    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=DocumentAnalysis,
            temperature=0.1,
        ),
    )

    parsed = json.loads(response.text)
    return {
        "model": model_name,
        "truncated": was_clipped,
        "analysis": parsed,
    }


def analyze_document(
    file_path: str,
    file_type: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    extracted = extract_document(file_path, file_type)
    full_text = extracted.get("full_text", "").strip()
    if not full_text:
        return {
            "model": model or os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
            "truncated": False,
            "analysis": {
                "document_type": "empty_or_unreadable",
                "title": file_path,
                "summary": "No extractable text was found in the document.",
                "language": "unknown",
                "key_fields": [],
                "entities": [],
                "line_items": [],
                "financials": {},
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
    result = analyze_text(full_text, metadata=meta, model=model)
    result["extraction_summary"] = meta
    return result


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python analyze.py <path_to_file> [file_type]")
        sys.exit(1)
    out = analyze_document(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    print(json.dumps(out, ensure_ascii=False, indent=2))
'''

Path("analyze.py").write_text(code, encoding="utf-8")
print("WROTE analyze.py SUCCESSFULLY")