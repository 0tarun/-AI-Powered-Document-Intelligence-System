const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

async function parseResponse(res, fallbackMessage) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || fallbackMessage);
  }
  return data;
}

export async function uploadDocument(file) {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_BASE}/documents/upload`, {
    method: "POST",
    body: formData,
  });

  return parseResponse(res, "Failed to upload document.");
}

export async function listDocuments(status = "") {
  const params = new URLSearchParams();
  if (status) {
    params.set("status", status);
  }
  const queryString = params.toString();
  const url = queryString ? `${API_BASE}/documents?${queryString}` : `${API_BASE}/documents`;

  const res = await fetch(url);
  return parseResponse(res, "Failed to load documents.");
}

export async function getDocumentDetails(documentId) {
  const res = await fetch(`${API_BASE}/documents/${documentId}/details`);
  return parseResponse(res, "Failed to fetch document details.");
}

export async function searchDocuments(query, topK = 5) {
  const res = await fetch(`${API_BASE}/documents/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, top_k: topK }),
  });

  return parseResponse(res, "Failed to perform semantic search.");
}