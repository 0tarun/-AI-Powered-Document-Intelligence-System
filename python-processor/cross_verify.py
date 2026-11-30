from __future__ import annotations

from typing import Any


def _norm_str(val: Any) -> str:
    return str(val).strip().lower() if val is not None else ""


def _to_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def cross_verify_documents(
    source_doc: dict[str, Any],
    target_doc: dict[str, Any],
    tolerance: float = 0.05,
) -> dict[str, Any]:
    """Compare two extracted invoice/document payloads (PDF-to-PDF or PDF-to-Excel)."""
    discrepancies: list[dict[str, Any]] = []
    matched_fields: list[str] = []

    text_fields = ["invoice_number", "invoice_date", "supplier_name", "customer_name", "currency"]
    numeric_fields = ["subtotal", "tax", "total"]

    for field in text_fields:
        a = _norm_str(source_doc.get(field))
        b = _norm_str(target_doc.get(field))
        if not a and not b:
            continue
        if a == b:
            matched_fields.append(field)
        else:
            discrepancies.append({
                "field": field,
                "source_value": source_doc.get(field),
                "target_value": target_doc.get(field),
                "reason": "Value mismatch",
            })

    for field in numeric_fields:
        a_num = _to_float(source_doc.get(field))
        b_num = _to_float(target_doc.get(field))
        if a_num is None and b_num is None:
            continue
        if a_num is not None and b_num is not None and abs(a_num - b_num) <= tolerance:
            matched_fields.append(field)
        else:
            discrepancies.append({
                "field": field,
                "source_value": a_num,
                "target_value": b_num,
                "difference": (round(a_num - b_num, 2) if a_num is not None and b_num is not None else None),
                "reason": "Numeric mismatch",
            })

    src_items = source_doc.get("line_items") or []
    tgt_items = target_doc.get("line_items") or []
    if len(src_items) != len(tgt_items):
        discrepancies.append({
            "field": "line_items.count",
            "source_value": len(src_items),
            "target_value": len(tgt_items),
            "reason": "Line item count differs",
        })
    elif src_items:
        matched_fields.append("line_items.count")

    total_checked = len(matched_fields) + len(discrepancies)
    match_ratio = round(len(matched_fields) / total_checked, 4) if total_checked > 0 else 1.0

    return {
        "is_match": len(discrepancies) == 0,
        "match_ratio": match_ratio,
        "matched_fields": matched_fields,
        "discrepancies": discrepancies,
    }
