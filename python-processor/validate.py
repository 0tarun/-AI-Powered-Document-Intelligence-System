from __future__ import annotations

import json
import sys
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from analyze import DocumentAnalysis, analyze_document


class ValidationIssue(BaseModel):
    code: str
    message: str
    field: str | None = None


class ValidationResult(BaseModel):
    is_valid: bool
    status: str = Field(description="passed | passed_with_warnings | failed")
    errors: list[ValidationIssue] = Field(default_factory=list)
    warnings: list[ValidationIssue] = Field(default_factory=list)
    normalized_analysis: dict[str, Any] | None = None


def validate_analysis_payload(payload: dict[str, Any]) -> dict[str, Any]:
    errors: list[ValidationIssue] = []
    warnings: list[ValidationIssue] = []

    raw_analysis = payload.get("analysis", payload)
    if not isinstance(raw_analysis, dict):
        errors.append(
            ValidationIssue(
                code="INVALID_ANALYSIS_TYPE",
                message="Analysis payload must be a JSON object.",
                field="analysis",
            )
        )
        return ValidationResult(
            is_valid=False,
            status="failed",
            errors=errors,
            warnings=warnings,
        ).model_dump()

    try:
        parsed = DocumentAnalysis.model_validate(raw_analysis)
    except ValidationError as exc:
        for err in exc.errors():
            loc = ".".join(str(x) for x in err.get("loc", []))
            errors.append(
                ValidationIssue(
                    code="SCHEMA_VALIDATION_ERROR",
                    message=err.get("msg", "Invalid schema value"),
                    field=loc or None,
                )
            )
        return ValidationResult(
            is_valid=False,
            status="failed",
            errors=errors,
            warnings=warnings,
        ).model_dump()

    if not parsed.title.strip():
        warnings.append(
            ValidationIssue(
                code="MISSING_TITLE",
                message="Document title is empty.",
                field="title",
            )
        )

    if not parsed.summary.strip():
        warnings.append(
            ValidationIssue(
                code="MISSING_SUMMARY",
                message="Document summary is empty.",
                field="summary",
            )
        )

    doc_type = parsed.document_type.strip().lower()
    fin = parsed.financials

    # Financial checks
    for field_name in ("subtotal", "tax", "total"):
        val = getattr(fin, field_name)
        if val is not None and val < 0:
            errors.append(
                ValidationIssue(
                    code="NEGATIVE_FINANCIAL_AMOUNT",
                    message=f"{field_name} cannot be negative ({val}).",
                    field=f"financials.{field_name}",
                )
            )

    if fin.subtotal is not None and fin.total is not None:
        expected_total = fin.subtotal + (fin.tax or 0.0)
        tolerance = max(0.05, abs(expected_total) * 0.02)
        if abs(expected_total - fin.total) > tolerance:
            warnings.append(
                ValidationIssue(
                    code="FINANCIAL_TOTAL_MISMATCH",
                    message=(
                        f"Subtotal ({fin.subtotal}) + tax ({fin.tax or 0.0}) = "
                        f"{expected_total:.2f}, which differs from total ({fin.total})."
                    ),
                    field="financials.total",
                )
            )

    if doc_type in {"invoice", "receipt"}:
        if fin.total is None:
            warnings.append(
                ValidationIssue(
                    code="MISSING_INVOICE_TOTAL",
                    message=f"Document type is '{doc_type}' but total amount is missing.",
                    field="financials.total",
                )
            )
        if not parsed.line_items:
            warnings.append(
                ValidationIssue(
                    code="MISSING_LINE_ITEMS",
                    message=f"Document type is '{doc_type}' but no line items were extracted.",
                    field="line_items",
                )
            )

    # Line item arithmetic check
    for idx, item in enumerate(parsed.line_items):
        if item.quantity is not None and item.quantity < 0:
            errors.append(
                ValidationIssue(
                    code="NEGATIVE_QUANTITY",
                    message=f"Line item {idx + 1} has negative quantity ({item.quantity}).",
                    field=f"line_items[{idx}].quantity",
                )
            )
        if item.unit_price is not None and item.unit_price < 0:
            errors.append(
                ValidationIssue(
                    code="NEGATIVE_UNIT_PRICE",
                    message=f"Line item {idx + 1} has negative unit_price ({item.unit_price}).",
                    field=f"line_items[{idx}].unit_price",
                )
            )
        if (
            item.quantity is not None
            and item.unit_price is not None
            and item.total is not None
        ):
            expected_line_total = item.quantity * item.unit_price
            tol = max(0.05, abs(expected_line_total) * 0.02)
            if abs(expected_line_total - item.total) > tol:
                warnings.append(
                    ValidationIssue(
                        code="LINE_ITEM_TOTAL_MISMATCH",
                        message=(
                            f"Item '{item.description}': qty ({item.quantity}) * "
                            f"unit_price ({item.unit_price}) = {expected_line_total:.2f}, "
                            f"differs from total ({item.total})."
                        ),
                        field=f"line_items[{idx}].total",
                    )
                )

    is_valid = len(errors) == 0
    if not is_valid:
        status = "failed"
    elif warnings:
        status = "passed_with_warnings"
    else:
        status = "passed"

    return ValidationResult(
        is_valid=is_valid,
        status=status,
        errors=errors,
        warnings=warnings,
        normalized_analysis=parsed.model_dump(),
    ).model_dump()


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python validate.py <path_to_file> [file_type]")
        sys.exit(1)

    analyzed = analyze_document(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    validation = validate_analysis_payload(analyzed)
    print(json.dumps(validation, ensure_ascii=False, indent=2))