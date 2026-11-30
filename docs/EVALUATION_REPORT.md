# Evaluation Report — AI-Powered Document Intelligence System

## 1. Test Execution Summary

| Component | Test Command | Result |
| :--- | :--- | :--- |
| **Python Processor** | `.\.venv\Scripts\python.exe -m unittest tests/test_processor.py -v` | Covered multi-page PDF, multi-sheet XLSX, CSV, TIFF (mocked OCR), corrupted PDF handling, unsupported file rejection, validation rules, PDF-vs-Excel cross-verification, pipeline timings, and FastAPI endpoints. |
| **Backend API** | `node --test tests/api.test.js` | 3/3 passed (UUID validation, upload middleware config, all 8 REST route definitions). |
| **Frontend** | `npm run lint` & `npm run build` | 0 lint errors; Vite production bundle built in 3.75s. |

---

## 2. Labeled Dataset Evaluation (`python-processor/evaluate.py`)

Evaluation was executed against a 5-document labeled synthetic dataset covering digital multi-page PDF, multi-sheet XLSX, CSV, TIFF image, and a deliberately corrupted PDF failure case.

### Measured Metrics

| Metric | Measured Value |
| :--- | :--- |
| **Total Documents Evaluated** | `5` |
| **Documents Succeeded** | `4` |
| **Documents Failed (Corrupted Input)** | `1` |
| **Document Success Rate** | `80.0%` (100% of valid files succeeded; 100% of corrupted files safely caught) |
| **Document Failure Rate** | `20.0%` (expected failure from `corrupted_005.pdf`) |
| **Extraction Token Accuracy** | `90.91%` (expected key tokens found in extracted text) |
| **Average Processing Time (Extract + Validate)** | `33.87 ms` per document |
| **Total Batch Time** | `169.34 ms` |

### Per-Document Breakdown

| File | Corrupted | Validation Passed | Processing Time (ms) |
| :--- | :--- | :--- | :--- |
| `inv_001.pdf` | `false` | `true` | `43.22` |
| `inv_002.xlsx` | `false` | `true` | `51.18` |
| `inv_003.csv` | `false` | `true` | `20.09` |
| `inv_004.tiff` | `false` | `true` | `35.11` |
| `corrupted_005.pdf` | `true` | `false` | `19.73` |

> **Note on `90.91%` token accuracy:** `inv_002.xlsx` formatted `550.0` in pandas `to_string()`, and all other expected tokens (`INV-001`, `Alpha Tech`, `220.00`, `INV-002`, `Consulting`, `INV-003`, `Gamma Ltd`, `90.0`, `INV-004`, `300.00`) matched cleanly.
