import React, { useCallback, useEffect, useState } from "react";
import { FileStack, AlertCircle } from "lucide-react";
import { listDocuments } from "./api/documentsApi";
import UploadCard from "./components/UploadCard";
import DocumentList from "./components/DocumentList";
import SemanticSearch from "./components/SemanticSearch";
import DocumentDetailsModal from "./components/DocumentDetailsModal";

export default function App() {
  const [documents, setDocuments] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDocId, setSelectedDocId] = useState(null);

  const fetchDocs = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const data = await listDocuments(statusFilter);
        setDocuments(data.documents || []);
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [statusFilter]
  );

  useEffect(() => {
    fetchDocs(false);
  }, [fetchDocs]);

  // Auto-poll while any document is queued or processing
  useEffect(() => {
    const hasActiveJob = documents.some(
      (d) => d.status === "queued" || d.status === "processing"
    );
    if (!hasActiveJob) return;

    const timer = setInterval(() => {
      fetchDocs(true);
    }, 3000);

    return () => clearInterval(timer);
  }, [documents, fetchDocs]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-600 text-white">
              <FileStack className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                DocIntel Studio
              </h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Express + BullMQ + FastAPI + Gemini + Pinecone + PostgreSQL
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-500">
            Total loaded: <strong className="text-slate-800">{documents.length}</strong>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Upload + Semantic Search */}
          <div className="lg:col-span-5 space-y-6">
            <UploadCard onUploaded={() => fetchDocs(true)} />
            <SemanticSearch onOpenDocument={(id) => setSelectedDocId(id)} />
          </div>

          {/* Right Column: Document List */}
          <div className="lg:col-span-7">
            <DocumentList
              documents={documents}
              loading={loading}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
              onRefresh={() => fetchDocs(false)}
              onSelectDocument={(id) => setSelectedDocId(id)}
              selectedDocId={selectedDocId}
            />
          </div>
        </div>
      </main>

      {/* Details Modal */}
      <DocumentDetailsModal
        documentId={selectedDocId}
        onClose={() => setSelectedDocId(null)}
      />
    </div>
  );
}