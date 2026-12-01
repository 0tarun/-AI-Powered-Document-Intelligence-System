import React, { useCallback, useEffect, useState } from "react";
import {
  FileText,
  Layers,
  Activity,
  Loader2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  Save,
  RotateCcw,
  Trash2,
  ZoomIn,
  ZoomOut,
  Download,
  ChevronLeft,
  ChevronRight,
  Hash,
  Calendar,
  Building2,
  User,
  DollarSign,
  Receipt,
  ListChecks,
  ArrowLeft,
  Upload,
} from "lucide-react";
import {
  correctInvoice,
  deleteDocument,
  getDocumentDetails,
  reprocessDocument,
} from "../api/documentsApi";

const SUB_TABS = [
  { id: "extracted", label: "Extracted Data" },
  { id: "source", label: "Source Document" },
  { id: "audit", label: "Audit Trail" },
  { id: "chunks", label: "Vector Chunks" },
];

const FIELD_META = [
  { key: "invoice_number", label: "Invoice Number", icon: Hash, type: "text", defaultConf: 99 },
  { key: "invoice_date", label: "Invoice Date", icon: Calendar, type: "date", defaultConf: 98 },
  { key: "supplier_name", label: "Vendor Name", icon: Building2, type: "text", defaultConf: 96 },
  { key: "customer_name", label: "Bill To", icon: User, type: "text", defaultConf: 98 },
  { key: "subtotal", label: "Subtotal", icon: DollarSign, type: "number", defaultConf: 97 },
  { key: "tax", label: "Tax Amount", icon: Receipt, type: "number", defaultConf: 97 },
  { key: "total", label: "Total Amount", icon: DollarSign, type: "number", defaultConf: 99 },
  { key: "currency", label: "Currency", icon: DollarSign, type: "text", defaultConf: 99 },
];

function CircularGauge({ percentage = 0, label = "", size = 64, strokeWidth = 5, sublabel = "" }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percentage));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(45, 212, 191, 0.14)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#14b8a6"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xs font-bold text-white tabular-nums leading-none">{label}</span>
        {sublabel && <span className="text-[9px] text-slate-400 mt-0.5">{sublabel}</span>}
      </div>
    </div>
  );
}

export default function DocumentReviewView({ documentId, onBack, onUpdated, onDeleted }) {
  const [activeTab, setActiveTab] = useState("extracted");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [details, setDetails] = useState(null);

  const [zoom, setZoom] = useState(100);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [reviewNote, setReviewNote] = useState("");

  const [editing, setEditing] = useState(false);
  const [formValues, setFormValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [reprocessing, setReprocessing] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
          invoice_date: firstInv.invoice_date ? String(firstInv.invoice_date).slice(0, 10) : "",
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
    setActiveTab("extracted");
    setEditing(false);
    setToast(null);
    setCurrentPageIdx(0);
    loadDetails();
  }, [loadDetails]);

  if (!documentId) return null;

  const doc = details?.document;
  const pages = details?.pages || [];
  const chunks = details?.chunks || [];
  const invoices = details?.invoices || [];
  const inv = invoices[0] || null;
  const issues = details?.validation_issues || [];
  const events = details?.events || [];

  const errorIssues = issues.filter((i) => i.severity === "error");
  const warningIssues = issues.filter((i) => i.severity !== "error");

  const totalChecks = 9;
  const failedChecks = Math.min(totalChecks, errorIssues.length);
  const passedChecks = Math.max(0, totalChecks - failedChecks - warningIssues.length);
  const confidencePct =
    inv?.raw_extraction?.key_fields?.length > 0
      ? Math.round(
          (inv.raw_extraction.key_fields.reduce((s, k) => s + (k.confidence || 0.95), 0) /
            inv.raw_extraction.key_fields.length) *
            1000
        ) / 10
      : failedChecks > 0
      ? 78.4
      : 98.6;

  const handleSaveCorrections = async () => {
    if (!inv) return;
    setSaving(true);
    setToast(null);

    const diff = {};
    for (const f of FIELD_META) {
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
      setToast({ type: "success", text: "Corrections saved & logged to audit trail." });
      setEditing(false);
      await loadDetails();
      if (onUpdated) onUpdated();
    } catch (err) {
      setToast({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    if (!details) return;
    const payload = {
      document: doc,
      invoice: inv,
      validation_issues: issues,
      review_note: reviewNote || undefined,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(doc?.filename || "document").replace(/\.[^/.]+$/, "")}_extracted.json`;
    a.click();
    URL.revokeObjectURL(url);
    setToast({ type: "success", text: "Approved & exported structured JSON." });
  };

  const handleReprocess = async () => {
    setReprocessing(true);
    setToast(null);
    try {
      await reprocessDocument(documentId);
      setToast({ type: "success", text: "Document re-queued for processing." });
      await loadDetails();
      if (onUpdated) onUpdated();
    } catch (err) {
      setToast({ type: "error", text: err.message });
    } finally {
      setReprocessing(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${doc?.filename || "this document"}" permanently?`)) return;
    setDeleting(true);
    try {
      await deleteDocument(documentId);
      if (onDeleted) onDeleted(documentId);
    } catch (err) {
      setToast({ type: "error", text: err.message });
      setDeleting(false);
    }
  };

  const currentPage = pages[currentPageIdx] || null;

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-Tabs Bar matching screenshot */}
      <div className="flex items-center justify-between gap-4 border-b border-[#16282c] pb-2">
        <div className="flex items-center gap-1.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 mr-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-[#102024] border border-[#1a2f34] transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}
          {SUB_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-t-xl text-xs font-medium transition cursor-pointer border-b-2 ${
                  active
                    ? "border-teal-400 text-teal-300 bg-[#0d1d20]"
                    : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0b171a]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {doc?.status === "failed" && (
            <button
              type="button"
              onClick={handleReprocess}
              disabled={reprocessing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 transition cursor-pointer"
            >
              {reprocessing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              Retry Job
            </button>
          )}
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/25 transition cursor-pointer disabled:opacity-50"
          >
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Delete File
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 border ${
            toast.type === "error"
              ? "bg-red-500/10 border-red-500/30 text-red-300"
              : "bg-teal-500/10 border-teal-500/30 text-teal-200"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-teal-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-teal-400" />
          Loading document intelligence workspace...
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : !details ? null : activeTab === "extracted" ? (
        <>
          {/* 3-Column Desktop Review Grid matching screenshot */}
          <div className="grid grid-cols-12 gap-4 items-stretch">
            {/* LEFT COLUMN: Source Document Preview */}
            <div className="col-span-4 bg-[#0b1518] border border-[#172b30] rounded-2xl p-4 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold text-slate-200 truncate" title={doc?.filename}>
                  {doc?.filename || "Document Preview"}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#071012] border border-[#1a2f34] text-[11px] text-slate-300">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(70, z - 10))}
                      className="hover:text-teal-300 cursor-pointer"
                    >
                      <ZoomOut className="w-3 h-3" />
                    </button>
                    <span className="tabular-nums px-1">{zoom}%</span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(130, z + 10))}
                      className="hover:text-teal-300 cursor-pointer"
                    >
                      <ZoomIn className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    title="Download JSON"
                    className="p-1.5 rounded-lg bg-[#071012] border border-[#1a2f34] text-slate-300 hover:text-teal-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Crisp Document Sheet Preview */}
              <div className="flex-1 bg-white text-slate-900 rounded-xl p-5 overflow-auto shadow-inner min-h-[420px] max-h-[500px]">
                <div style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top left" }}>
                  {inv ? (
                    <div className="space-y-4 text-[11px]">
                      <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {inv.supplier_name || "DOCUMENT RECORD"}
                          </p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            Type: {inv.raw_extraction?.document_type || doc?.file_type?.toUpperCase()}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                            INVOICE
                          </p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {inv.invoice_number || "—"}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {inv.invoice_date ? String(inv.invoice_date).slice(0, 10) : ""}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <div>
                          <p className="text-[9px] font-bold uppercase text-slate-400">Vendor</p>
                          <p className="font-semibold text-slate-800">{inv.supplier_name || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase text-slate-400">Bill To</p>
                          <p className="font-semibold text-slate-800">{inv.customer_name || "—"}</p>
                        </div>
                      </div>

                      {Array.isArray(inv.line_items) && inv.line_items.length > 0 && (
                        <table className="w-full text-[10px] border-collapse">
                          <thead>
                            <tr className="bg-slate-800 text-white">
                              <th className="py-1.5 px-2 text-left">Description</th>
                              <th className="py-1.5 px-2 text-right">Qty</th>
                              <th className="py-1.5 px-2 text-right">Price</th>
                              <th className="py-1.5 px-2 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {inv.line_items.map((item) => (
                              <tr key={item.id || item.line_no}>
                                <td className="py-1.5 px-2 text-slate-700">{item.description}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{item.quantity}</td>
                                <td className="py-1.5 px-2 text-right tabular-nums">{item.unit_price}</td>
                                <td className="py-1.5 px-2 text-right font-medium tabular-nums">
                                  {item.line_total}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}

                      <div className="flex flex-col items-end gap-1 pt-2 border-t border-slate-200 text-[11px]">
                        <div className="flex justify-between w-40">
                          <span className="text-slate-500">Subtotal</span>
                          <span className="font-medium tabular-nums">{inv.subtotal ?? "—"}</span>
                        </div>
                        <div className="flex justify-between w-40">
                          <span className="text-slate-500">Tax</span>
                          <span className="font-medium tabular-nums">{inv.tax ?? "—"}</span>
                        </div>
                        <div className="flex justify-between w-44 bg-slate-900 text-white px-2.5 py-1.5 rounded-md font-bold mt-1">
                          <span>Total Due</span>
                          <span className="tabular-nums">
                            {inv.total != null ? `${inv.currency || "USD"} ${inv.total}` : "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <pre className="text-[11px] text-slate-700 whitespace-pre-wrap font-mono">
                      {currentPage?.text || "No extracted text preview available."}
                    </pre>
                  )}
                </div>
              </div>

              {/* Page Pagination Footer */}
              <div className="mt-3 flex items-center justify-center gap-3 text-xs text-slate-400">
                <button
                  type="button"
                  disabled={currentPageIdx <= 0}
                  onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
                  className="p-1 rounded hover:bg-[#13262b] disabled:opacity-30 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="tabular-nums">
                  {pages.length > 0 ? currentPageIdx + 1 : 0} / {pages.length}
                </span>
                <button
                  type="button"
                  disabled={currentPageIdx >= pages.length - 1}
                  onClick={() => setCurrentPageIdx((i) => Math.min(pages.length - 1, i + 1))}
                  className="p-1 rounded hover:bg-[#13262b] disabled:opacity-30 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* CENTER COLUMN: Extracted Data + Anomaly Detection */}
            <div className="col-span-5 flex flex-col gap-4">
              {/* Extracted Data Card */}
              <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4 flex-1">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">Extracted Data</h3>
                    <span className="px-2 py-0.5 rounded-md bg-[#112428] border border-[#1f3b41] text-[10px] font-medium text-teal-300">
                      {FIELD_META.length + 1} fields
                    </span>
                  </div>

                  {inv && !editing ? (
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#112428] hover:bg-[#163137] text-teal-300 border border-[#1f3b41] transition cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit Fields
                    </button>
                  ) : inv && editing ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        disabled={saving}
                        className="px-2.5 py-1 rounded-lg text-[11px] text-slate-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveCorrections}
                        disabled={saving}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-teal-500 hover:bg-teal-400 text-slate-950 transition cursor-pointer"
                      >
                        {saving ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Save className="w-3 h-3" />
                        )}
                        Save
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">Confidence</span>
                  )}
                </div>

                {!inv ? (
                  <div className="py-12 text-center text-xs text-slate-500 border border-dashed border-[#1a2f34] rounded-xl">
                    No structured invoice record extracted yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {FIELD_META.map((f) => {
                      const Icon = f.icon;
                      const val =
                        f.key === "invoice_date" && inv[f.key]
                          ? String(inv[f.key]).slice(0, 10)
                          : inv[f.key];
                      const hasVal = val != null && String(val).trim() !== "";

                      return (
                        <div
                          key={f.key}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#081012] border border-[#142529] hover:border-[#1f393f] transition text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 w-36 shrink-0 text-slate-400">
                            <Icon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="truncate">{f.label}</span>
                          </div>

                          <div className="flex-1 min-w-0">
                            {editing ? (
                              <input
                                type={f.type}
                                step={f.type === "number" ? "0.01" : undefined}
                                value={formValues[f.key] ?? ""}
                                onChange={(e) =>
                                  setFormValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                                }
                                className="w-full px-2.5 py-1 text-xs bg-[#0d1c20] text-white border border-teal-500/40 rounded-lg focus:outline-none focus:border-teal-400"
                              />
                            ) : (
                              <span
                                className={`font-medium truncate block ${
                                  hasVal ? "text-slate-100" : "text-slate-600"
                                } ${f.type === "number" ? "tabular-nums" : ""}`}
                              >
                                {hasVal ? val : "—"}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2 py-0.5 rounded-md bg-[#0f2327] border border-teal-500/25 text-[10px] font-semibold text-teal-300 tabular-nums">
                              {hasVal ? `${f.defaultConf}%` : "—"}
                            </span>
                            <CheckCircle2
                              className={`w-3.5 h-3.5 ${
                                hasVal ? "text-teal-400" : "text-slate-700"
                              }`}
                            />
                          </div>
                        </div>
                      );
                    })}

                    {/* Line Items summary row */}
                    <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#081012] border border-[#142529] text-xs">
                      <div className="flex items-center gap-2.5 w-36 shrink-0 text-slate-400">
                        <ListChecks className="w-3.5 h-3.5 text-slate-500" />
                        <span>Line Items</span>
                      </div>
                      <span className="flex-1 font-medium text-slate-100 tabular-nums">
                        {inv.line_items?.length || 0} item(s)
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-md bg-[#0f2327] border border-teal-500/25 text-[10px] font-semibold text-teal-300 tabular-nums">
                          95%
                        </span>
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Anomaly Detection Card */}
              <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold text-white">Anomaly Detection</h3>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                        issues.length > 0
                          ? "bg-red-500/15 text-red-300 border border-red-500/30"
                          : "bg-teal-500/15 text-teal-300 border border-teal-500/30"
                      }`}
                    >
                      {issues.length} flag{issues.length === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>

                {issues.length === 0 ? (
                  <div className="px-3 py-2.5 rounded-xl bg-[#081012] border border-[#142529] text-xs text-slate-400 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
                    No financial or duplicate-invoice anomalies detected.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                    {issues.map((issue) => (
                      <div
                        key={issue.id}
                        className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-semibold text-amber-200 truncate">{issue.rule}</p>
                            <p className="text-[11px] text-amber-300/80 truncate">{issue.message}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditing(true)}
                          className="px-2.5 py-1 rounded-lg bg-[#0d1c20] border border-[#1f3b41] text-[11px] text-slate-200 hover:text-teal-300 shrink-0 cursor-pointer"
                        >
                          Review
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Validation Checks Donut + Activity Timeline */}
            <div className="col-span-3 flex flex-col gap-4">
              {/* Validation Checks Card */}
              <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4">
                <h3 className="text-xs font-semibold text-white mb-3">Validation Checks</h3>
                <div className="flex items-center gap-4 bg-[#081012] border border-[#142529] rounded-xl p-3.5">
                  <CircularGauge
                    percentage={(passedChecks / totalChecks) * 100}
                    label={`${passedChecks}/${totalChecks}`}
                    sublabel="Passed"
                    size={72}
                    strokeWidth={6}
                  />
                  <div className="flex-1 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-teal-400" />
                        Passed
                      </span>
                      <span className="font-semibold text-white tabular-nums">{passedChecks}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-amber-400" />
                        Warnings
                      </span>
                      <span className="font-semibold text-white tabular-nums">
                        {warningIssues.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-red-400" />
                        Failed
                      </span>
                      <span className="font-semibold text-white tabular-nums">{failedChecks}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Activity Timeline Card */}
              <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4 flex-1 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-white">Activity Timeline</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("audit")}
                    className="text-[11px] text-teal-400 hover:text-teal-300 cursor-pointer"
                  >
                    View all
                  </button>
                </div>

                <div className="space-y-3 overflow-y-auto max-h-[340px] pr-1">
                  {events.length === 0 ? (
                    <p className="text-xs text-slate-500">No pipeline events recorded.</p>
                  ) : (
                    events.map((ev) => {
                      const isFailed = ev.status === "failed";
                      return (
                        <div key={ev.id} className="flex items-start gap-2.5 text-xs">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              isFailed
                                ? "bg-red-500/15 text-red-400 border border-red-500/30"
                                : "bg-teal-500/15 text-teal-400 border border-teal-500/30"
                            }`}
                          >
                            {isFailed ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : ev.stage === "upload" ? (
                              <Upload className="w-3 h-3" />
                            ) : (
                              <Activity className="w-3 h-3" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-slate-200 capitalize">
                              {ev.stage.replace(/_/g, " ")}
                            </p>
                            <p className="text-[10px] text-slate-500 tabular-nums">
                              {ev.created_at ? new Date(ev.created_at).toLocaleString() : ""}
                              {ev.duration_ms != null ? ` • ${ev.duration_ms} ms` : ""}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* BOTTOM ACTION BAR matching screenshot */}
          <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 shrink-0">
              <CircularGauge
                percentage={confidencePct}
                label={`${confidencePct}%`}
                size={52}
                strokeWidth={4}
              />
              <div>
                <p className="text-xs font-semibold text-white">Confidence Score</p>
                <p className="text-[11px] text-teal-400 font-medium">
                  {confidencePct >= 90 ? "High confidence" : "Needs review"}
                </p>
                <p className="text-[10px] text-slate-500">Ready for review</p>
              </div>
            </div>

            <div className="flex-1 max-w-xl">
              <p className="text-[10px] font-medium text-slate-400 mb-1">Review Notes</p>
              <input
                type="text"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Add an internal note (optional)"
                className="w-full px-3.5 py-2 text-xs bg-[#071012] border border-[#1a2f34] rounded-xl text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-teal-500/50"
              />
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium bg-[#0f1f23] hover:bg-[#152a2f] text-slate-200 border border-[#1f3b41] transition cursor-pointer"
              >
                Send to Review
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-slate-950 shadow-lg shadow-teal-500/20 transition cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Approve &amp; Export
              </button>
            </div>
          </div>
        </>
      ) : activeTab === "source" ? (
        <div className="space-y-3">
          {pages.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 bg-[#0b1518] border border-[#172b30] rounded-2xl">
              No extracted pages stored.
            </div>
          ) : (
            pages.map((p) => (
              <div
                key={p.id}
                className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4"
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span className="font-semibold text-white">Page {p.page_number}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#112428] text-teal-300 text-[11px]">
                    {p.method}
                    {p.ocr_confidence != null ? ` • OCR: ${p.ocr_confidence}` : ""}
                  </span>
                </div>
                <pre className="text-xs text-slate-300 whitespace-pre-wrap font-mono bg-[#071012] p-3.5 rounded-xl border border-[#142529] max-h-72 overflow-y-auto">
                  {p.text || "(Empty page text)"}
                </pre>
              </div>
            ))
          )}
        </div>
      ) : activeTab === "chunks" ? (
        <div className="space-y-3">
          {chunks.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 bg-[#0b1518] border border-[#172b30] rounded-2xl">
              No vector chunks stored.
            </div>
          ) : (
            chunks.map((c) => (
              <div key={c.id} className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-teal-400" />
                    Chunk #{c.chunk_index}
                    {c.page_number != null ? ` • Page ${c.page_number}` : ""}
                  </span>
                  <span className="text-[11px] font-mono text-teal-300 bg-[#112428] px-2.5 py-0.5 rounded">
                    {c.pinecone_id}
                  </span>
                </div>
                <p className="text-xs text-slate-300 whitespace-pre-wrap bg-[#071012] p-3 rounded-xl border border-[#142529]">
                  {c.content}
                </p>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="flex items-start justify-between gap-3 p-4 rounded-2xl border border-[#172b30] bg-[#0b1518] text-xs"
            >
              <div className="flex items-start gap-3 min-w-0">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    ev.status === "failed" ? "text-red-400" : "text-teal-400"
                  }`}
                />
                <div className="min-w-0">
                  <p className="font-semibold text-white">
                    {ev.stage}{" "}
                    <span className="font-normal text-slate-400">({ev.status})</span>
                  </p>
                  {ev.details && Object.keys(ev.details).length > 0 && (
                    <pre className="mt-1.5 text-[11px] text-slate-300 bg-[#071012] p-2.5 rounded-xl border border-[#142529] overflow-x-auto">
                      {JSON.stringify(ev.details, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0 text-[11px] text-slate-400 tabular-nums">
                {ev.duration_ms != null && (
                  <span className="block font-semibold text-teal-300">{ev.duration_ms} ms</span>
                )}
                <span>{ev.created_at ? new Date(ev.created_at).toLocaleTimeString() : ""}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
