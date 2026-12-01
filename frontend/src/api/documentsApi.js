const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";
const BACKEND_ORIGIN = API_BASE.endsWith("/api")
  ? API_BASE.slice(0, -4)
  : API_BASE.replace(/\/$/, "");

async function parseResponse(res, fallbackMessage) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || fallbackMessage);
  }
  return data;
}

export async function checkHealth() {
  const healthUrl = BACKEND_ORIGIN ? `${BACKEND_ORIGIN}/health` : "/health";
  const res = await fetch(healthUrl);
  return parseResponse(res, "Backend health check failed.");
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

export async function listDocuments({ status = "", q = "", page = 1, limit = 20 } = {}) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  if (page) params.set("page", String(page));
  if (limit) params.set("limit", String(limit));

  const queryString = params.toString();
  const url = queryString ? `${API_BASE}/documents?${queryString}` : `${API_BASE}/documents`;

  const res = await fetch(url);
  return parseResponse(res, "Failed to load documents.");
}

export async function getDocumentDetails(documentId) {
  const res = await fetch(`${API_BASE}/documents/${documentId}/details`);
  return parseResponse(res, "Failed to fetch document details.");
}

export async function searchDocuments(query, topK = 5, fileType = "") {
  const res = await fetch(`${API_BASE}/documents/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query,
      top_k: topK,
      ...(fileType ? { file_type: fileType } : {}),
    }),
  });

  return parseResponse(res, "Failed to perform semantic search.");
}

export async function correctInvoice(documentId, corrections) {
  const res = await fetch(`${API_BASE}/documents/${documentId}/correct`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ corrections }),
  });

  return parseResponse(res, "Failed to save invoice corrections.");
}

export async function reprocessDocument(documentId) {
  const res = await fetch(`${API_BASE}/documents/${documentId}/reprocess`, {
    method: "POST",
  });

  return parseResponse(res, "Failed to reprocess document.");
}

export async function deleteDocument(documentId) {
  const res = await fetch(`${API_BASE}/documents/${documentId}`, {
    method: "DELETE",
  });

  return parseResponse(res, "Failed to delete document.");
}
