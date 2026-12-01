import React, { useState } from "react";
import {
  RefreshCw,
  FileCheck2,
  Clock,
  Loader2,
  AlertTriangle,
  Eye,
  RotateCcw,
  Trash2,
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
    completed: "bg-teal-500/15 text-teal-300 border-teal-500/30",
    processing: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    queued: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    failed: "bg-red-500/15 text-red-300 border-red-500/30",
  };

  const icons = {
    completed: <FileCheck2 className="w-3.5 h-3.5" />,
    processing: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    queued: <Clock className="w-3.5 h-3.5" />,
    failed: <AlertTriangle className="w-3.5 h-3.5" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
        styles[status] || "bg-slate-800 text-slate-300 border-slate-700"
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
    PDF: "bg-rose-500/15 text-rose-300 border-rose-500/25",
    XLSX: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    XLS: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    CSV: "bg-teal-500/15 text-teal-300 border-teal-500/25",
    PNG: "bg-violet-500/15 text-violet-300 border-violet-500/25",
    JPG: "bg-violet-500/15 text-violet-300 border-violet-500/25",
    JPEG: "bg-violet-500/15 text-violet-300 border-violet-500/25",
    TIFF: "bg-amber-500/15 text-amber-300 border-amber-500/25",
    TIF: "bg-amber-500/15 text-amber-300 border-amber-500/25",
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
        colors[upper] || "bg-slate-800 text-slate-300 border-slate-700"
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
  onDelete,
  selectedDocId,
}) {
  const [reprocessingId, setReprocessingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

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

  const handleDeleteClick = async (e, doc) => {
    e.stopPropagation();
    if (!onDelete) return;
    if (!window.confirm(`Delete "${doc.filename}" permanently?`)) return;
    setDeletingId(doc.id);
    try {
      await onDelete(doc.id);
    } finally {
      setDeletingId(null);
    }
  };

  const page = pagination?.page || 1;
  const totalPages = pagination?.totalPages || 1;
  const total = pagination?.total ?? documents.length;

  return (
    <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl flex flex-col overflow-hidden">
      {/* Toolbar Header */}
      <div className="px-5 py-4 border-b border-[#16282c] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-white">Document Repository</h2>
          <p className="text-xs text-slate-400">
            {total} total record{total === 1 ? "" : "s"} in PostgreSQL
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keywordFilter}
              onChange={(e) => onKeywordChange(e.target.value)}
              placeholder="Search filename, vendor, invoice..."
              className="pl-8 pr-3 py-1.5 text-xs w-60 border border-[#1a2f34] rounded-xl bg-[#071012] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-teal-500/60 transition"
            />
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-teal-300 bg-[#071012] hover:bg-[#112428] border border-[#1a2f34] px-3 py-1.5 rounded-xl transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-5 py-2.5 bg-[#081012] border-b border-[#16282c] flex items-center gap-1.5">
        {STATUS_FILTERS.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.label}
              type="button"
              onClick={() => onStatusChange(tab.value)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                active
                  ? "bg-teal-500/20 text-teal-300 border border-teal-500/30"
                  : "text-slate-400 hover:text-slate-200 hover:bg-[#102024]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Desktop Data Table */}
      <div className="overflow-x-auto flex-1">
        {loading && documents.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
            Loading documents...
          </div>
        ) : documents.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            <FileText className="w-8 h-8 mx-auto mb-2 text-slate-600" />
            No documents found matching your filters.
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#16282c] bg-[#081012] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-5">Document</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Size</th>
                <th className="py-3 px-3">Pages</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Uploaded</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#132327] text-xs">
              {documents.map((doc) => {
                const isSelected = selectedDocId === doc.id;
                const isReprocessing = reprocessingId === doc.id;
                const isDeleting = deletingId === doc.id;

                return (
                  <tr
                    key={doc.id}
                    onClick={() => onSelectDocument(doc.id)}
                    className={`transition cursor-pointer ${
                      isSelected ? "bg-teal-500/10" : "hover:bg-[#0f1d21]"
                    }`}
                  >
                    <td className="py-3.5 px-5 max-w-[260px]">
                      <p className="font-semibold text-slate-100 truncate" title={doc.filename}>
                        {doc.filename}
                      </p>
                      {doc.error_message ? (
                        <p className="text-[11px] text-red-400 truncate mt-0.5" title={doc.error_message}>
                          {doc.error_message}
                        </p>
                      ) : (
                        <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                          {doc.id}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <FileTypeBadge type={doc.file_type} />
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-slate-300 tabular-nums">
                      {doc.size_bytes ? `${(Number(doc.size_bytes) / 1024).toFixed(1)} KB` : "—"}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-slate-300 tabular-nums">
                      {doc.page_count != null ? doc.page_count : "—"}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <StatusBadge status={doc.status} />
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-slate-400 tabular-nums">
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
                            title="Retry failed job"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-lg transition cursor-pointer disabled:opacity-50"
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
                          title="Review & Inspect"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-300 bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/30 rounded-lg transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Review
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDeleteClick(e, doc)}
                          disabled={isDeleting}
                          title="Delete document"
                          className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/15 rounded-lg transition cursor-pointer disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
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
        <div className="px-5 py-3 border-t border-[#16282c] bg-[#081012] flex items-center justify-between text-xs text-slate-400">
          <span>
            Page <strong className="text-white">{page}</strong> of{" "}
            <strong className="text-white">{totalPages}</strong>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1 || loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1a2f34] bg-[#0b1518] hover:bg-[#112428] text-slate-300 disabled:opacity-40 cursor-pointer transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages || loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1a2f34] bg-[#0b1518] hover:bg-[#112428] text-slate-300 disabled:opacity-40 cursor-pointer transition"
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
