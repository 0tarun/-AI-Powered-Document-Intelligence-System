import React from "react";
import { RefreshCw, FileCheck2, Clock, Loader2, AlertTriangle, Eye } from "lucide-react";

const STATUS_FILTERS = [
  { label: "All", value: "" },
  { label: "Queued", value: "queued" },
  { label: "Processing", value: "processing" },
  { label: "Completed", value: "completed" },
  { label: "Failed", value: "failed" },
];

function StatusBadge({ status }) {
  const styles = {
    completed: "bg-emerald-100 text-emerald-800 border-emerald-200",
    processing: "bg-blue-100 text-blue-800 border-blue-200",
    queued: "bg-amber-100 text-amber-800 border-amber-200",
    failed: "bg-red-100 text-red-800 border-red-200",
  };

  const icons = {
    completed: <FileCheck2 className="w-3.5 h-3.5" />,
    processing: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    queued: <Clock className="w-3.5 h-3.5" />,
    failed: <AlertTriangle className="w-3.5 h-3.5" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        styles[status] || "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      {icons[status] || null}
      {status || "unknown"}
    </span>
  );
}

export default function DocumentList({
  documents,
  loading,
  statusFilter,
  onStatusChange,
  onRefresh,
  onSelectDocument,
  selectedDocId,
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-800">Documents</h2>
          <p className="text-xs text-slate-500">
            Showing latest {documents.length} record{documents.length === 1 ? "" : "s"}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 px-3 py-1.5 rounded-lg transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        {STATUS_FILTERS.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.label}
              type="button"
              onClick={() => onStatusChange(tab.value)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                active
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading && documents.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading documents...
        </div>
      ) : documents.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-lg">
          No documents found for this filter.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-1">
          {documents.map((doc) => {
            const isSelected = selectedDocId === doc.id;
            return (
              <div
                key={doc.id}
                onClick={() => onSelectDocument(doc.id)}
                className={`py-3 px-3 rounded-lg transition cursor-pointer flex items-center justify-between gap-3 ${
                  isSelected ? "bg-indigo-50/80" : "hover:bg-slate-50"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{doc.filename}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-1">
                    <span className="uppercase font-semibold text-slate-600">
                      {doc.file_type || "file"}
                    </span>
                    <span>•</span>
                    <span>
                      {doc.size_bytes ? `${(Number(doc.size_bytes) / 1024).toFixed(1)} KB` : "—"}
                    </span>
                    {doc.page_count != null && (
                      <>
                        <span>•</span>
                        <span>{doc.page_count} page(s)</span>
                      </>
                    )}
                    <span>•</span>
                    <span>
                      {doc.created_at ? new Date(doc.created_at).toLocaleString() : ""}
                    </span>
                  </div>
                  {doc.error_message && (
                    <p className="text-[11px] text-red-600 mt-1 truncate">{doc.error_message}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge status={doc.status} />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDocument(doc.id);
                    }}
                    title="Inspect details"
                    className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}