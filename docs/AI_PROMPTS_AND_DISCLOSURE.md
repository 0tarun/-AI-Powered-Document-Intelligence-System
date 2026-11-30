# AI Prompts & AI-Assisted Development Disclosure

## 1. Production Extraction Prompt (`python-processor/analyze.py`)

The system uses Google Gemini (`gemini-3.8-flash` with fallback to `gemini-3.8-flash-lite` and `gemini-2.5-flash-lite`) with strict JSON schema enforcement (`DocumentAnalysis` Pydantic model) and `temperature=0.1`:

```text
You are an AI Document Intelligence analyst.
Analyze the following extracted document content and return accurate structured data.
Extract invoice_number, invoice_date (YYYY-MM-DD), supplier_name, customer_name, financials (subtotal, tax, total, currency), and line_items when present.
If a field or financial number is not present or uncertain, do NOT invent or guess—leave it null or empty.

Document Metadata: {meta_block}
Truncated for length: {was_clipped}

Document Content:
{clipped_text}
```

### Design Safeguards
- **No Hallucination**: Explicit instruction to leave missing or uncertain fields `null` or empty.
- **Structured Output**: Enforced via `response_mime_type="application/json"` and `response_schema=DocumentAnalysis`.
- **Large Document Windowing**: `_prepare_text_window()` preserves the first 65% (headers, invoice metadata) and trailing 35% (totals, summaries) when documents exceed 60,000 characters.

---

## 2. AI-Assisted Development Disclosure

AI coding assistance was used during development for:
- Codebase auditing, bug identification, and refactoring across Node.js, Python, and React.
- Designing the desktop UI components in React + Tailwind CSS.
- Generating unit test scaffolds, evaluation scripts, and technical documentation.

All generated code was reviewed, integrated, and verified against automated tests and production builds.
