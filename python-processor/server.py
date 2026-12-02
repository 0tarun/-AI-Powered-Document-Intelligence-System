from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from analyze import analyze_document
from cross_verify import cross_verify_documents
from extract import extract_document
from index_pinecone import search_documents
from process import process_document
from validate import validate_analysis_payload

app = FastAPI(
    title="AI Document Intelligence Processor",
    version="1.0.0",
)


class ExtractRequest(BaseModel):
    file_path: str
    file_type: str | None = None


class AnalyzeRequest(BaseModel):
    file_path: str
    file_type: str | None = None
    model: str | None = None


class ValidateRequest(BaseModel):
    payload: dict[str, Any]


class CrossVerifyRequest(BaseModel):
    source: dict[str, Any]
    target: dict[str, Any]
    tolerance: float = 0.05


class ProcessRequest(BaseModel):
    file_path: str
    file_type: str | None = None
    document_id: str | None = None
    model: str | None = None
    index_to_pinecone: bool = True
    namespace: str | None = None


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    top_k: int = Field(default=5, ge=1, le=50)
    index_name: str | None = None
    namespace: str | None = None


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "python-processor"}


@app.post("/extract")
def endpoint_extract(req: ExtractRequest) -> dict[str, Any]:
    try:
        return extract_document(req.file_path, req.file_type)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/analyze")
def endpoint_analyze(req: AnalyzeRequest) -> dict[str, Any]:
    try:
        return analyze_document(req.file_path, req.file_type, req.model)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/validate")
def endpoint_validate(req: ValidateRequest) -> dict[str, Any]:
    try:
        return validate_analysis_payload(req.payload)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/cross-verify")
def endpoint_cross_verify(req: CrossVerifyRequest) -> dict[str, Any]:
    try:
        return cross_verify_documents(req.source, req.target, req.tolerance)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/process")
def endpoint_process(req: ProcessRequest) -> dict[str, Any]:
    try:
        return process_document(
            file_path=req.file_path,
            file_type=req.file_type,
            document_id=req.document_id,
            model=req.model,
            index_to_pinecone=req.index_to_pinecone,
            namespace=req.namespace,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/process-upload")
def endpoint_process_upload(
    file: UploadFile = File(...),
    document_id: str | None = Form(None),
    file_type: str | None = Form(None),
    index_to_pinecone: bool = Form(True),
    namespace: str | None = Form(None),
) -> dict[str, Any]:
    suffix = Path(file.filename or "").suffix or (f".{file_type}" if file_type else "")
    tmp_fd, tmp_path = tempfile.mkstemp(suffix=suffix)
    os.close(tmp_fd)
    try:
        with open(tmp_path, "wb") as out_file:
            shutil.copyfileobj(file.file, out_file)

        return process_document(
            file_path=tmp_path,
            file_type=file_type,
            document_id=document_id,
            index_to_pinecone=index_to_pinecone,
            namespace=namespace,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


@app.post("/search")
def endpoint_search(req: SearchRequest) -> dict[str, Any]:
    try:
        results = search_documents(
            query=req.query,
            top_k=req.top_k,
            index_name=req.index_name,
            namespace=req.namespace,
        )
        return {"query": req.query, "results": results}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
