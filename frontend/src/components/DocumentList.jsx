import React, { useState } from "react";
import {
  RefreshCw,
  FileCheck2,
  Clock,
  Loader2,
  AlertTriangle,
  Eye,
  RotateCcw,
  Search,
  ChevronLeft,
  ChevronRight,
  FileText,
} from "lucide-react";

const STATUS_FILTERS = [
  { label: "All", value: "" },
  { label: "Queued", value: "queued" },
  { label: "Processing", value: "processing" },
  { label: "Completed", value: "completed" },
  { label: "Failed", value: "failed" },
];

function StatusBadge({ status }) {
  const styles = {
    completed: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    processing: "bg-blue-50 text-blue-700 border-blue-200/80",
    queued: "bg-amber-50 text-amber-700 border-amber-200/80",
    failed: "bg-red-50 text-red-700 border-red-200/80",
  };

  const icons = {
    completed: <FileCheck2 className="w-3.5 h-3.5" />,
    processing: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    queued: <Clock className="w-3.5 h-3.5" />,
    failed: <AlertTriangle className="w-3.5 h-3.5" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
        styles[status] || "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      {icons[status] || null}
      <span className="capitalize">{status || "unknown"}</span>
    </span>
  );
}

function FileTypeBadge({ type }) {
  const upper = (type || "FILE").toUpperCase();
  const colors = {
    PDF: "bg-rose-50 text-rose-700 border-rose-200/70",
    XLSX: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
    XLS: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
    CSV: "bg-teal-50 text-teal-700 border-teal-200/70",
    PNG: "bg-violet-50 text-violet-700 border-violet-200/70",
    JPG: "bg-violet-50 text-violet-700 border-violet-200/70",
    JPEG: "bg-violet-50 text-violet-700 border-violet-200/70",
    TIFF: "bg-amber-50 text-amber-700 border-amber-200/70",
    TIF: "bg-amber-50 text-amber-700 border-amber-200/70",
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
        colors[upper] || "bg-slate-100 text-slate-600 border-slate-200"
      }`}
    >
      {upper}
    </span>
  );
}

export default function DocumentList({
  documents,
  pagination,
  loading,
  statusFilter,
  keywordFilter,
  onKeywordChange,
  onStatusChange,
  onPageChange,
  onRefresh,
  onSelectDocument,
  onReprocess,
  selectedDocId,
}) {
  const [reprocessingId, setReprocessingId] = useState(null);

  const filteredDocs = keywordFilter.trim()
    ? documents.filter((d) => {
        const q = keywordFilter.trim().toLowerCase();
        return (
          (d.filename || "").toLowerCase().includes(q) ||
          (d.file_type || "").toLowerCase().includes(q) ||
          (d.id || "").toLowerCase().includes(q)
        );
      })
    : documents;

  const handleReprocessClick = async (e, docId) => {
    e.stopPropagation();
    if (!onReprocess) return;
    setReprocessingId(docId);
    try {
      await onReprocess(docId);
    } finally {
      setReprocessingId(null);
    }
  };

  const page = pagination?.page || 1;
  const totalPages = pagination?.totalPages || 1;
  const total = pagination?.total ?? documents.length;

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs flex flex-col overflow-hidden">
      {/* Toolbar Header */}
      <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Document Repository</h2>
            <p className="text-xs text-slate-500">
              {total} total record{total === 1 ? "" : "s"} in PostgreSQL
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Keyword Filter */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keywordFilter}
              onChange={(e) => onKeywordChange(e.target.value)}
              placeholder="Filter by filename or type..."
              className="pl-8 pr-3 py-1.5 text-xs w-56 border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            />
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
      </div>

      {/* Filter Tabs */}
      <div className="px-5 py-2.5 bg-slate-50/60 border-b border-slate-200/70 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {STATUS_FILTERS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => onStatusChange(tab.value)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {keywordFilter.trim() && (
          <span className="text-[11px] text-slate-500">
            Showing {filteredDocs.length} matching on this page
          </span>
        )}
      </div>

      {/* Desktop Data Table */}
      <div className="overflow-x-auto flex-1">
        {loading && documents.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            Loading documents...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400">
            <FileText className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            No documents found matching your filters.
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Document</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Size</th>
                <th className="py-3 px-3">Pages</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Uploaded</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredDocs.map((doc) => {
                const isSelected = selectedDocId === doc.id;
                const isReprocessing = reprocessingId === doc.id;

                return (
                  <tr
                    key={doc.id}
                    onClick={() => onSelectDocument(doc.id)}
                    className={`transition cursor-pointer ${
                      isSelected ? "bg-indigo-50/70" : "hover:bg-slate-50/90"
                    }`}
                  >
                    <td className="py-3.5 px-5 max-w-[260px]">
                      <p className="font-semibold text-slate-800 truncate" title={doc.filename}>
                        {doc.filename}
                      </p>
                      {doc.error_message ? (
                        <p
                          className="text-[11px] text-red-600 truncate mt-0.5"
                          title={doc.error_message}
                        >
                          {doc.error_message}
                        </p>
                      ) : (
                        <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                          {doc.id}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <FileTypeBadge type={doc.file_type} />
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-slate-600 tabular-nums">
                      {doc.size_bytes ? `${(Number(doc.size_bytes) / 1024).toFixed(1)} KB` : "—"}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-slate-600 tabular-nums">
                      {doc.page_count != null ? doc.page_count : "—"}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <StatusBadge status={doc.status} />
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-slate-500 tabular-nums">
                      {doc.created_at
                        ? new Date(doc.created_at).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </td>

                    <td className="py-3.5 px-5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {doc.status === "failed" && (
                          <button
                            type="button"
                            onClick={(e) => handleReprocessClick(e, doc.id)}
                            disabled={isReprocessing}
                            title="Reprocess failed document"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-lg transition cursor-pointer disabled:opacity-50"
                          >
                            {isReprocessing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            Retry
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectDocument(doc.id);
                          }}
                          title="Inspect details"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100/80 rounded-lg transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="px-5 py-3 border-t border-slate-200/80 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong className="text-slate-900">{page}</strong> of{" "}
            <strong className="text-slate-900">{totalPages}</strong>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1 || loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages || loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
