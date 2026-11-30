from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from pinecone import EmbedQuery, Pinecone

from extract import extract_document

env_candidates = [
    Path(__file__).resolve().parent / ".env",
    Path(__file__).resolve().parent.parent / ".env",
    Path(__file__).resolve().parent.parent / "backend" / ".env",
    Path(__file__).resolve().parent.parent.parent / ".env",
]
for env_path in env_candidates:
    if env_path.exists():
        load_dotenv(env_path, override=False)


def chunk_text(
    text: str,
    chunk_size: int = 1000,
    chunk_overlap: int = 150,
) -> list[str]:
    cleaned = " ".join(text.split())
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    step = max(1, chunk_size - chunk_overlap)

    while start < len(cleaned):
        end = min(len(cleaned), start + chunk_size)
        chunk = cleaned[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(cleaned):
            break
        start += step

    return chunks


def _get_pinecone_index(index_name: str | None = None):
    api_key = os.getenv("PINECONE_API_KEY")
    if not api_key:
        raise RuntimeError("PINECONE_API_KEY is not set in environment or .env")

    target_index = (
        index_name
        or os.getenv("PINECONE_INDEX_NAME")
        or os.getenv("PINECONE_INDEX")
    )
    if not target_index:
        raise RuntimeError("PINECONE_INDEX_NAME or PINECONE_INDEX is not set in .env")

    pc = Pinecone(api_key=api_key)
    return pc.Index(target_index)


def index_document_to_pinecone(
    document_id: str,
    file_path: str,
    file_type: str | None = None,
    title: str | None = None,
    index_name: str | None = None,
    namespace: str | None = None,
    full_text: str | None = None,
) -> dict[str, Any]:
    # Use provided full_text to avoid double extraction (Issue #15 fix)
    if full_text is None:
        extracted = extract_document(file_path, file_type)
        full_text = (extracted.get("full_text") or "").strip()

    if not full_text:
        return {
            "document_id": document_id,
            "indexed": False,
            "chunks_count": 0,
            "reason": "No text extracted from document.",
        }

    chunks = chunk_text(full_text)
    doc_title = title or Path(file_path).name
    target_namespace = namespace or os.getenv("PINECONE_NAMESPACE") or "documents"
    index = _get_pinecone_index(index_name)

    documents: list[dict[str, Any]] = []
    for idx, chunk in enumerate(chunks):
        documents.append({
            "_id": f"{document_id}_chunk_{idx}",
            "chunk_text": chunk[:1500],
            "title": doc_title,
        })

    upsert_batch_size = 50
    upserted_count = 0
    for i in range(0, len(documents), upsert_batch_size):
        batch = documents[i : i + upsert_batch_size]
        index.documents.upsert(namespace=target_namespace, documents=batch)
        upserted_count += len(batch)

    resolved_index = (
        index_name
        or os.getenv("PINECONE_INDEX_NAME")
        or os.getenv("PINECONE_INDEX")
    )
    return {
        "document_id": document_id,
        "indexed": True,
        "index_name": resolved_index,
        "namespace": target_namespace,
        "chunks_count": len(chunks),
        "upserted_count": upserted_count,
    }


def search_documents(
    query: str,
    top_k: int = 5,
    index_name: str | None = None,
    namespace: str | None = None,
) -> dict[str, Any]:
    target_namespace = namespace or os.getenv("PINECONE_NAMESPACE") or "documents"
    index = _get_pinecone_index(index_name)
    target_fields = ["chunk_text", "title"]

    res = index.documents.search(
        namespace=target_namespace,
        top_k=top_k,
        score_by=[EmbedQuery(query=query, field="chunk_text")],
        include_fields=target_fields,
    )

    matches: list[dict[str, Any]] = []
    for doc in getattr(res, "matches", None) or []:
        fields_data: dict[str, Any] = {}
        for f in target_fields:
            val = getattr(doc, f, None)
            if val is not None:
                fields_data[f] = val
        matches.append({
            "id": getattr(doc, "id", None),
            "score": getattr(doc, "score", None),
            "fields": fields_data,
        })

    return {
        "namespace": target_namespace,
        "matches": matches,
    }


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python index_pinecone.py <document_id> <path_to_file> [file_type]")
        sys.exit(1)

    doc_id = sys.argv[1]
    target_path = sys.argv[2]
    ftype = sys.argv[3] if len(sys.argv) > 3 else None

    result = index_document_to_pinecone(doc_id, target_path, ftype)
    print(json.dumps(result, ensure_ascii=False, indent=2))
