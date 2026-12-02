# AI Prompts & Development Notes

## Extraction Prompt (`python-processor/analyze.py`)

We use Google Gemini (`gemini-3.8-flash`, with fallback to `gemini-3.8-flash-lite` and `gemini-2.5-flash-lite`) at `temperature=0.1` with a strict Pydantic response schema (`DocumentAnalysis`) so the output always matches our database columns.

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

### Key Choices
- **Low temperature (`0.1`)**: Keeps numeric and date extraction consistent across runs.
- **Null over guessing**: The prompt explicitly instructs the model to leave missing fields `null` instead of fabricating values.
- **Large document handling**: Documents over 60,000 characters keep the first 65% (headers, vendor/customer info) and last 35% (totals, summaries) so key financial figures aren't lost.

---

## AI-Assisted Development Disclosure

AI coding tools were used during development to assist with:
- Reviewing edge cases in the Express/BullMQ worker and FastAPI endpoints
- Refining React/Tailwind UI components for the desktop review layout
- Writing unit test boilerplate and documentation drafts

All code was reviewed, integrated, and tested locally and on the deployed environment.
