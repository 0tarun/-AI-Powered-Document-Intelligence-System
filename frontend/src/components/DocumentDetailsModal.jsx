import React, { useEffect, useState } from "react";
import {
  X,
  FileText,
  Layers,
  Receipt,
  Activity,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { getDocumentDetails } from "../api/documentsApi";

const TABS = [
  { id: "overview", label: "Extraction & Invoice", icon: Receipt },
  { id: "pages", label: "Pages", icon: FileText },
  { id: "chunks", label: "Chunks", icon: Layers },
  { id: "events", label: "Events", icon: Activity },
];

export default function DocumentDetailsModal({ documentId, onClose }) {
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [details, setDetails] = useState(null);

  useEffect(() => {
    if (!documentId) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await getDocumentDetails(documentId);
        if (!cancelled) {
          setDetails(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  if (!documentId) return null;

  const doc = details?.document;
  const pages = details?.pages || [];
  const chunks = details?.chunks || [];
  const invoices = details?.invoices || [];
  const issues = details?.validation_issues || [];
  const events = details?.events || [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">
              {doc?.filename || "Document Details"}
            </h2>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              ID: {documentId}
              {doc?.status ? ` • Status: ${doc.status}` : ""}
              {doc?.page_count != null ? ` • Pages: ${doc.page_count}` : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 border-b border-slate-200 bg-slate-50/70 flex gap-1 overflow-x-auto">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const count =
              tab.id === "pages"
                ? pages.length
                : tab.id === "chunks"
                ? chunks.length
                : tab.id === "events"
                ? events.length
                : null;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 transition whitespace-nowrap cursor-pointer ${
                  active
                    ? "border-indigo-600 text-indigo-600 bg-white"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
                {count !== null && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full bg-slate-200/80 text-slate-700 text-[10px]">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" />
              Fetching document details...
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : !details ? null : activeTab === "overview" ? (
            <div className="space-y-4">
              {invoices.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  No structured extraction / invoice record found for this document.
                </div>
              ) : (
                invoices.map((inv) => {
                  const raw = inv.raw_extraction || {};
                  const notes = Array.isArray(raw.anomalies_or_notes)
                    ? raw.anomalies_or_notes
                    : [];

                  return (
                    <div
                      key={inv.id}
                      className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                            {raw.document_type || "Extraction Record"}
                          </span>
                          <h3 className="text-sm font-bold text-slate-800">
                            {raw.title || inv.invoice_number || "Untitled Extraction"}
                          </h3>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-200/80 text-slate-700">
                          Review: {inv.review_status || "pending"}
                        </span>
                      </div>

                      {raw.summary && (
                        <p className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-slate-200/80">
                          {raw.summary}
                        </p>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="bg-white p-2.5 rounded-lg border border-slate-200/70">
                          <span className="text-slate-400 block">Supplier</span>
                          <span className="font-semibold text-slate-800">
                            {inv.supplier_name || "—"}
                          </span>
                        </div>
                        <div className="bg-white p-2.5 rounded-lg border border-slate-200/70">
                          <span className="text-slate-400 block">Customer</span>
                          <span className="font-semibold text-slate-800">
                            {inv.customer_name || "—"}
                          </span>
                        </div>
                        <div className="bg-white p-2.5 rounded-lg border border-slate-200/70">
                          <span className="text-slate-400 block">Subtotal</span>
                          <span className="font-semibold text-slate-800">
                            {inv.subtotal != null ? `${inv.currency} ${inv.subtotal}` : "—"}
                          </span>
                        </div>
                        <div className="bg-white p-2.5 rounded-lg border border-slate-200/70">
                          <span className="text-slate-400 block">Total</span>
                          <span className="font-semibold text-slate-800">
                            {inv.total != null ? `${inv.currency} ${inv.total}` : "—"}
                          </span>
                        </div>
                      </div>

                      {Array.isArray(inv.line_items) && inv.line_items.length > 0 && (
                        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-slate-100 text-slate-600">
                              <tr>
                                <th className="py-2 px-3">#</th>
                                <th className="py-2 px-3">Description</th>
                                <th className="py-2 px-3">Qty</th>
                                <th className="py-2 px-3">Unit Price</th>
                                <th className="py-2 px-3">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {inv.line_items.map((item) => (
                                <tr key={item.id || item.line_no}>
                                  <td className="py-2 px-3">{item.line_no}</td>
                                  <td className="py-2 px-3">{item.description}</td>
                                  <td className="py-2 px-3">{item.quantity}</td>
                                  <td className="py-2 px-3">{item.unit_price}</td>
                                  <td className="py-2 px-3 font-medium">{item.line_total}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {notes.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-amber-800">
                            Notes / Fallback Logs
                          </p>
                          {notes.map((n, i) => (
                            <p
                              key={i}
                              className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5 break-words"
                            >
                              {typeof n === "string" ? n : JSON.stringify(n)}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {issues.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Validation Issues ({issues.length})
                  </h4>
                  {issues.map((issue) => (
                    <div
                      key={issue.id}
                      className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
                    >
                      <span className="font-semibold uppercase mr-2">{issue.severity}:</span>
                      {issue.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === "pages" ? (
            pages.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No extracted pages stored in PostgreSQL.
              </div>
            ) : (
              <div className="space-y-3">
                {pages.map((p) => (
                  <div
                    key={p.id}
                    className="border border-slate-200 rounded-xl p-4 bg-slate-50/40"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                      <span className="font-semibold text-slate-800">
                        Page {p.page_number}
                      </span>
                      <span>
                        Method: <strong className="text-slate-700">{p.method}</strong>
                        {p.ocr_confidence != null ? ` • OCR: ${p.ocr_confidence}` : ""}
                      </span>
                    </div>
                    <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans bg-white p-3 rounded-lg border border-slate-100 max-h-72 overflow-y-auto">
                      {p.text || "(Empty page text)"}
                    </pre>
                  </div>
                ))}
              </div>
            )
          ) : activeTab === "chunks" ? (
            chunks.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No chunks stored in PostgreSQL.
              </div>
            ) : (
              <div className="space-y-3">
                {chunks.map((c) => (
                  <div
                    key={c.id}
                    className="border border-slate-200 rounded-xl p-4 bg-slate-50/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                      <span className="font-semibold text-slate-800">
                        Chunk #{c.chunk_index}
                        {c.page_number != null ? ` • Page ${c.page_number}` : ""}
                      </span>
                      <span className="text-[11px] font-mono text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                        {c.pinecone_id}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 whitespace-pre-wrap bg-white p-3 rounded-lg border border-slate-100">
                      {c.content}
                    </p>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-2.5">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800">
                        {ev.stage}{" "}
                        <span className="font-normal text-slate-500">({ev.status})</span>
                      </p>
                      {ev.details && Object.keys(ev.details).length > 0 && (
                        <pre className="mt-1 text-[11px] text-slate-600 bg-white p-2 rounded border border-slate-100 overflow-x-auto">
                          {JSON.stringify(ev.details, null, 2)}
                        </pre>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 text-[11px] text-slate-500">
                    {ev.duration_ms != null && (
                      <span className="block font-medium text-slate-700">
                        {ev.duration_ms} ms
                      </span>
                    )}
                    <span>
                      {ev.created_at ? new Date(ev.created_at).toLocaleTimeString() : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}