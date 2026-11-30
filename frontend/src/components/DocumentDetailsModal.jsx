import React, { useCallback, useEffect, useState } from "react";
import {
  X,
  FileText,
  Layers,
  Receipt,
  Activity,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Pencil,
  Save,
  RotateCcw,
} from "lucide-react";
import {
  correctInvoice,
  getDocumentDetails,
  reprocessDocument,
} from "../api/documentsApi";

const TABS = [
  { id: "overview", label: "Extraction & Invoice", icon: Receipt },
  { id: "pages", label: "Pages", icon: FileText },
  { id: "chunks", label: "Vector Chunks", icon: Layers },
  { id: "events", label: "Pipeline Events", icon: Activity },
];

const EDITABLE_FIELDS = [
  { key: "invoice_number", label: "Invoice Number", type: "text" },
  { key: "invoice_date", label: "Invoice Date", type: "date" },
  { key: "supplier_name", label: "Supplier Name", type: "text" },
  { key: "customer_name", label: "Customer Name", type: "text" },
  { key: "subtotal", label: "Subtotal", type: "number" },
  { key: "tax", label: "Tax", type: "number" },
  { key: "total", label: "Total", type: "number" },
  { key: "currency", label: "Currency (3-letter)", type: "text" },
];

export default function DocumentDetailsModal({ documentId, onClose, onUpdated }) {
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [details, setDetails] = useState(null);

  // Manual correction state
  const [editing, setEditing] = useState(false);
  const [formValues, setFormValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);
  const [reprocessing, setReprocessing] = useState(false);

  const loadDetails = useCallback(async () => {
    if (!documentId) return;
    setLoading(true);
    setError("");
    try {
      const data = await getDocumentDetails(documentId);
      setDetails(data);
      const firstInv = data?.invoices?.[0];
      if (firstInv) {
        setFormValues({
          invoice_number: firstInv.invoice_number ?? "",
          invoice_date: firstInv.invoice_date
            ? String(firstInv.invoice_date).slice(0, 10)
            : "",
          supplier_name: firstInv.supplier_name ?? "",
          customer_name: firstInv.customer_name ?? "",
          subtotal: firstInv.subtotal ?? "",
          tax: firstInv.tax ?? "",
          total: firstInv.total ?? "",
          currency: firstInv.currency ?? "USD",
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    setActiveTab("overview");
    setEditing(false);
    setSaveMessage(null);
    loadDetails();
  }, [loadDetails]);

  if (!documentId) return null;

  const doc = details?.document;
  const pages = details?.pages || [];
  const chunks = details?.chunks || [];
  const invoices = details?.invoices || [];
  const issues = details?.validation_issues || [];
  const events = details?.events || [];

  const handleSaveCorrections = async (inv) => {
    setSaving(true);
    setSaveMessage(null);

    const diff = {};
    for (const f of EDITABLE_FIELDS) {
      const rawCurrent = inv[f.key] != null ? String(inv[f.key]) : "";
      const normalizedCurrent =
        f.key === "invoice_date" && rawCurrent ? rawCurrent.slice(0, 10) : rawCurrent;
      const nextVal = formValues[f.key] != null ? String(formValues[f.key]).trim() : "";

      if (nextVal !== normalizedCurrent) {
        if (f.type === "number") {
          diff[f.key] = nextVal === "" ? null : Number(nextVal);
        } else if (f.key === "currency") {
          diff[f.key] = (nextVal || "USD").slice(0, 3).toUpperCase();
        } else {
          diff[f.key] = nextVal === "" ? null : nextVal;
        }
      }
    }

    if (Object.keys(diff).length === 0) {
      setEditing(false);
      setSaving(false);
      return;
    }

    try {
      await correctInvoice(documentId, diff);
      setSaveMessage({ type: "success", text: "Corrections saved & logged to audit history." });
      setEditing(false);
      await loadDetails();
      if (onUpdated) onUpdated();
    } catch (err) {
      setSaveMessage({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleReprocess = async () => {
    setReprocessing(true);
    setSaveMessage(null);
    try {
      await reprocessDocument(documentId);
      setSaveMessage({ type: "success", text: "Document re-queued for processing." });
      await loadDetails();
      if (onUpdated) onUpdated();
    } catch (err) {
      setSaveMessage({ type: "error", text: err.message });
    } finally {
      setReprocessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {doc?.filename || "Document Inspector"}
              </h2>
              {doc?.status && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-slate-100 text-slate-700">
                  {doc.status}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5 font-mono">
              {documentId}
              {doc?.page_count != null ? ` • ${doc.page_count} page(s)` : ""}
              {doc?.file_type ? ` • ${doc.file_type.toUpperCase()}` : ""}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {doc?.status === "failed" && (
              <button
                type="button"
                onClick={handleReprocess}
                disabled={reprocessing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 transition cursor-pointer"
              >
                {reprocessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                Reprocess Job
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 border-b border-slate-200 bg-slate-50/80 flex gap-1">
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
                className={`inline-flex items-center gap-1.5 px-4 py-3 text-xs font-medium border-b-2 transition whitespace-nowrap cursor-pointer ${
                  active
                    ? "border-indigo-600 text-indigo-600 bg-white"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
                {count !== null && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[10px] tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5 bg-slate-50/30">
          {saveMessage && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                saveMessage.type === "error"
                  ? "bg-red-50 border-red-200 text-red-700"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
              }`}
            >
              {saveMessage.type === "error" ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{saveMessage.text}</span>
            </div>
          )}

          {loading ? (
            <div className="py-20 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
              Fetching document details...
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : !details ? null : activeTab === "overview" ? (
            <div className="space-y-5">
              {invoices.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl bg-white">
                  No structured extraction or invoice record found for this document.
                </div>
              ) : (
                invoices.map((inv, invIdx) => {
                  const raw = inv.raw_extraction || {};
                  const notes = Array.isArray(raw.anomalies_or_notes)
                    ? raw.anomalies_or_notes
                    : [];
                  const keyFields = Array.isArray(raw.key_fields) ? raw.key_fields : [];
                  const entities = Array.isArray(raw.entities) ? raw.entities : [];

                  return (
                    <div
                      key={inv.id}
                      className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-2xs"
                    >
                      {/* Invoice Header + Edit Controls */}
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                            {raw.document_type || "Extraction Record"}
                          </span>
                          <h3 className="text-base font-bold text-slate-900">
                            {raw.title || inv.invoice_number || "Untitled Extraction"}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                              inv.review_status === "corrected"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : inv.review_status === "needs_review"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            Review: {inv.review_status || "pending"}
                          </span>

                          {invIdx === 0 && !editing && (
                            <button
                              type="button"
                              onClick={() => setEditing(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/70 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit Fields
                            </button>
                          )}

                          {invIdx === 0 && editing && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditing(false)}
                                disabled={saving}
                                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveCorrections(inv)}
                                disabled={saving}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer disabled:opacity-50"
                              >
                                {saving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Save className="w-3.5 h-3.5" />
                                )}
                                Save Corrections
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {raw.summary && (
                        <p className="text-xs leading-relaxed text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200/70">
                          {raw.summary}
                        </p>
                      )}

                      {/* Structured Financial & Party Fields (Editable when editing=true) */}
                      {invIdx === 0 && editing ? (
                        <div className="grid grid-cols-4 gap-3 bg-indigo-50/40 p-4 rounded-xl border border-indigo-200/70">
                          {EDITABLE_FIELDS.map((f) => (
                            <div key={f.key}>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                {f.label}
                              </label>
                              <input
                                type={f.type}
                                step={f.type === "number" ? "0.01" : undefined}
                                value={formValues[f.key] ?? ""}
                                onChange={(e) =>
                                  setFormValues((prev) => ({
                                    ...prev,
                                    [f.key]: e.target.value,
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="grid grid-cols-4 gap-3 text-xs">
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
                            <span className="text-slate-400 block text-[11px]">Invoice #</span>
                            <span className="font-semibold text-slate-800 mt-0.5 block">
                              {inv.invoice_number || "—"}
                            </span>
                          </div>
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
                            <span className="text-slate-400 block text-[11px]">Invoice Date</span>
                            <span className="font-semibold text-slate-800 mt-0.5 block tabular-nums">
                              {inv.invoice_date ? String(inv.invoice_date).slice(0, 10) : "—"}
                            </span>
                          </div>
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
                            <span className="text-slate-400 block text-[11px]">Supplier</span>
                            <span className="font-semibold text-slate-800 mt-0.5 block truncate">
                              {inv.supplier_name || "—"}
                            </span>
                          </div>
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
                            <span className="text-slate-400 block text-[11px]">Customer</span>
                            <span className="font-semibold text-slate-800 mt-0.5 block truncate">
                              {inv.customer_name || "—"}
                            </span>
                          </div>
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
                            <span className="text-slate-400 block text-[11px]">Subtotal</span>
                            <span className="font-semibold text-slate-800 mt-0.5 block tabular-nums">
                              {inv.subtotal != null
                                ? `${inv.currency || ""} ${inv.subtotal}`.trim()
                                : "—"}
                            </span>
                          </div>
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
                            <span className="text-slate-400 block text-[11px]">Tax</span>
                            <span className="font-semibold text-slate-800 mt-0.5 block tabular-nums">
                              {inv.tax != null ? `${inv.currency || ""} ${inv.tax}`.trim() : "—"}
                            </span>
                          </div>
                          <div className="bg-indigo-50/60 p-3 rounded-xl border border-indigo-200/70 col-span-2">
                            <span className="text-indigo-500 block text-[11px] font-medium">
                              Total Amount
                            </span>
                            <span className="font-bold text-indigo-900 text-sm mt-0.5 block tabular-nums">
                              {inv.total != null
                                ? `${inv.currency || ""} ${inv.total}`.trim()
                                : "—"}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Line Items */}
                      {Array.isArray(inv.line_items) && inv.line_items.length > 0 && (
                        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[11px] uppercase">
                              <tr>
                                <th className="py-2.5 px-3">#</th>
                                <th className="py-2.5 px-3">Description</th>
                                <th className="py-2.5 px-3 text-right">Qty</th>
                                <th className="py-2.5 px-3 text-right">Unit Price</th>
                                <th className="py-2.5 px-3 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {inv.line_items.map((item) => (
                                <tr key={item.id || item.line_no} className="hover:bg-slate-50/60">
                                  <td className="py-2 px-3 text-slate-400 tabular-nums">
                                    {item.line_no}
                                  </td>
                                  <td className="py-2 px-3 font-medium text-slate-800">
                                    {item.description}
                                  </td>
                                  <td className="py-2 px-3 text-right tabular-nums">
                                    {item.quantity}
                                  </td>
                                  <td className="py-2 px-3 text-right tabular-nums">
                                    {item.unit_price}
                                  </td>
                                  <td className="py-2 px-3 text-right font-semibold tabular-nums">
                                    {item.line_total}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Key Fields */}
                      {keyFields.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-700">
                            Extracted Key Fields ({keyFields.length})
                          </p>
                          <div className="grid grid-cols-3 gap-2.5">
                            {keyFields.map((kf, idx) => (
                              <div
                                key={idx}
                                className="bg-slate-50/60 p-2.5 rounded-xl border border-slate-200/80 text-xs flex items-start justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <span className="text-slate-400 block text-[11px]">
                                    {kf.name}
                                  </span>
                                  <span className="font-medium text-slate-800 break-words">
                                    {kf.value}
                                  </span>
                                </div>
                                {typeof kf.confidence === "number" && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0 tabular-nums">
                                    {Math.round(kf.confidence * 100)}%
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Entities */}
                      {entities.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-slate-700">
                            Detected Entities ({entities.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {entities.map((ent, idx) => (
                              <span
                                key={idx}
                                className="px-2.5 py-1 rounded-full text-xs bg-indigo-50 text-indigo-700 border border-indigo-100"
                              >
                                {typeof ent === "string" ? ent : JSON.stringify(ent)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Notes */}
                      {notes.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-amber-800">
                            Anomalies / Notes
                          </p>
                          {notes.map((n, i) => (
                            <p
                              key={i}
                              className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 break-words"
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
                <div className="bg-white border border-red-200 rounded-2xl p-4 space-y-2">
                  <h4 className="text-xs font-semibold text-red-800">
                    Validation Issues ({issues.length})
                  </h4>
                  {issues.map((issue) => (
                    <div
                      key={issue.id}
                      className="p-3 rounded-xl bg-red-50/70 border border-red-100 text-xs text-red-800"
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
              <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl bg-white">
                No extracted pages stored in PostgreSQL.
              </div>
            ) : (
              <div className="space-y-3">
                {pages.map((p) => (
                  <div
                    key={p.id}
                    className="border border-slate-200 rounded-2xl p-4 bg-white shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-2.5">
                      <span className="font-semibold text-slate-900">Page {p.page_number}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {p.method}
                        {p.ocr_confidence != null ? ` • OCR: ${p.ocr_confidence}` : ""}
                      </span>
                    </div>
                    <pre className="text-xs text-slate-700 whitespace-pre-wrap font-mono bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 max-h-72 overflow-y-auto">
                      {p.text || "(Empty page text)"}
                    </pre>
                  </div>
                ))}
              </div>
            )
          ) : activeTab === "chunks" ? (
            chunks.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl bg-white">
                No chunks stored in PostgreSQL.
              </div>
            ) : (
              <div className="space-y-3">
                {chunks.map((c) => (
                  <div
                    key={c.id}
                    className="border border-slate-200 rounded-2xl p-4 bg-white shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                      <span className="font-semibold text-slate-900">
                        Chunk #{c.chunk_index}
                        {c.page_number != null ? ` • Page ${c.page_number}` : ""}
                      </span>
                      <span className="text-[11px] font-mono text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-md border border-indigo-100">
                        {c.pinecone_id}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-200/70">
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
                  className="flex items-start justify-between gap-3 p-4 rounded-2xl border border-slate-200 bg-white text-xs shadow-2xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        ev.status === "failed" ? "text-red-500" : "text-emerald-600"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        {ev.stage}{" "}
                        <span className="font-normal text-slate-500">({ev.status})</span>
                      </p>
                      {ev.details && Object.keys(ev.details).length > 0 && (
                        <pre className="mt-1.5 text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200/70 overflow-x-auto">
                          {JSON.stringify(ev.details, null, 2)}
                        </pre>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 text-[11px] text-slate-500 tabular-nums">
                    {ev.duration_ms != null && (
                      <span className="block font-semibold text-slate-800">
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
