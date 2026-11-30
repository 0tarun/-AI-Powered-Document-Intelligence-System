from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

from analyze import analyze_text
from extract import extract_document
from index_pinecone import index_document_to_pinecone
from validate import validate_analysis_payload


def process_document(
    file_path: str,
    file_type: str | None = None,
    document_id: str | None = None,
    model: str | None = None,
    index_to_pinecone: bool = True,
    namespace: str | None = None,
) -> dict[str, Any]:
    doc_id = document_id or Path(file_path).stem
    timings_ms: dict[str, int] = {}

    # 1. Extract
    t0 = time.perf_counter()
    extracted = extract_document(file_path, file_type)
    timings_ms["extract"] = int((time.perf_counter() - t0) * 1000)

    full_text = (extracted.get("full_text") or "").strip()
    meta = {
        "file_type": extracted.get("file_type"),
        "page_count": extracted.get("page_count"),
        "char_count": extracted.get("char_count"),
    }

    # 2. Analyze
    t1 = time.perf_counter()
    if full_text:
        try:
            analyzed = analyze_text(full_text, metadata=meta, model=model)
        except Exception as exc:
            err_msg = str(exc)
            is_transient = (
                "503" in err_msg
                or "UNAVAILABLE" in err_msg
                or "429" in err_msg
                or "RESOURCE_EXHAUSTED" in err_msg
            )
            if not is_transient:
                raise
            analyzed = {
                "model": model,
                "truncated": False,
                "analysis_status": "fallback_unavailable",
                "analysis_error": err_msg,
                "analysis": {
                    "document_type": "unclassified_due_to_model_load",
                    "title": Path(file_path).name,
                    "summary": "AI analysis temporarily skipped because the model was busy (503).",
                    "language": "unknown",
                    "key_fields": [],
                    "entities": [],
                    "line_items": [],
                    "financials": {
                        "subtotal": None,
                        "tax": None,
                        "total": None,
                        "currency": None,
                    },
                    "anomalies_or_notes": [f"Gemini transient error: {err_msg}"],
                },
            }
    else:
        analyzed = {
            "model": model,
            "truncated": False,
            "analysis": {
                "document_type": "empty_or_unreadable",
                "title": Path(file_path).name,
                "summary": "No extractable text was found in the document.",
                "language": "unknown",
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
        }
    timings_ms["analyze"] = int((time.perf_counter() - t1) * 1000)

    # 3. Validate
    t2 = time.perf_counter()
    validation = validate_analysis_payload(analyzed)
    timings_ms["validate"] = int((time.perf_counter() - t2) * 1000)

    # 4. Index to Pinecone
    indexing_result: dict[str, Any]
    if not index_to_pinecone:
        indexing_result = {"indexed": False, "skipped": True, "reason": "Disabled by flag"}
    elif not full_text:
        indexing_result = {"indexed": False, "skipped": True, "reason": "Empty text"}
    else:
        t3 = time.perf_counter()
        doc_title = (
            (validation.get("normalized_analysis") or {}).get("title")
            or Path(file_path).name
        )
        indexing_result = index_document_to_pinecone(
            document_id=doc_id,
            file_path=file_path,
            file_type=extracted.get("file_type") or file_type,
            title=doc_title,
            namespace=namespace,
            full_text=full_text,
        )
        timings_ms["index_pinecone"] = int((time.perf_counter() - t3) * 1000)

    timings_ms["total"] = sum(timings_ms.values())

    return {
        "document_id": doc_id,
        "extraction": {
            **meta,
            "pages": extracted.get("pages") or [],
            "full_text": full_text,
        },
        "analysis": analyzed.get("analysis"),
        "model": analyzed.get("model"),
        "validation": validation,
        "indexing": indexing_result,
        "timings_ms": timings_ms,
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python process.py <path_to_file> [file_type] [document_id]")
        sys.exit(1)

    path_arg = sys.argv[1]
    type_arg = sys.argv[2] if len(sys.argv) > 2 else None
    id_arg = sys.argv[3] if len(sys.argv) > 3 else None

    output = process_document(path_arg, type_arg, id_arg)
    print(json.dumps(output, ensure_ascii=False, indent=2))
