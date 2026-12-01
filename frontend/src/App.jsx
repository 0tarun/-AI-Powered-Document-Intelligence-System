import React, { useCallback, useEffect, useState } from "react";
import {
  FileStack,
  AlertCircle,
  LayoutDashboard,
  Sparkles,
  AlertTriangle,
  FileCheck2,
  Clock,
  Layers,
  Activity,
} from "lucide-react";
import {
  checkHealth,
  listDocuments,
  reprocessDocument,
} from "./api/documentsApi";
import UploadCard from "./components/UploadCard";
import DocumentList from "./components/DocumentList";
import SemanticSearch from "./components/SemanticSearch";
import DocumentDetailsModal from "./components/DocumentDetailsModal";

const NAV_ITEMS = [
  { id: "workspace", label: "Workspace", icon: LayoutDashboard },
  { id: "search", label: "Semantic Search", icon: Sparkles },
  { id: "failed", label: "Failed / Review", icon: AlertTriangle },
];

export default function App() {
  const [activeNav, setActiveNav] = useState("workspace");
  const [documents, setDocuments] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [keywordFilter, setKeywordFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [health, setHealth] = useState({ status: "checking" });

  const fetchDocs = useCallback(
    async (silent = false, targetPage = pagination.page) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const effectiveStatus = activeNav === "failed" ? "failed" : statusFilter;
        const data = await listDocuments({
          status: effectiveStatus,
          q: keywordFilter.trim(),
          page: targetPage,
          limit: pagination.limit,
        });
        setDocuments(data.documents || []);
        if (data.pagination) {
          setPagination(data.pagination);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [statusFilter, keywordFilter, activeNav, pagination.page, pagination.limit]
  );

  useEffect(() => {
    fetchDocs(false, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, keywordFilter, activeNav]);

  useEffect(() => {
    checkHealth()
      .then((res) => setHealth(res))
      .catch(() => setHealth({ status: "offline" }));
  }, []);

  // Auto-poll while any document is queued or processing
  useEffect(() => {
    const hasActiveJob = documents.some(
      (d) => d.status === "queued" || d.status === "processing"
    );
    if (!hasActiveJob) return;

    const timer = setInterval(() => {
      fetchDocs(true, pagination.page);
    }, 3000);

    return () => clearInterval(timer);
  }, [documents, fetchDocs, pagination.page]);

  const handleReprocess = async (docId) => {
    try {
      await reprocessDocument(docId);
      fetchDocs(true, pagination.page);
    } catch (err) {
      setError(err.message);
    }
  };

  const completedCount = documents.filter((d) => d.status === "completed").length;
  const activeCount = documents.filter(
    (d) => d.status === "queued" || d.status === "processing"
  ).length;
  const failedCount = documents.filter((d) => d.status === "failed").length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col shrink-0 sticky top-0 h-screen border-r border-slate-800">
        {/* Brand */}
        <div className="px-5 h-16 flex items-center gap-3 border-b border-slate-800/80">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <FileStack className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white tracking-tight">DocIntel Studio</h1>
            <p className="text-[11px] text-slate-400">AI Document Intelligence</p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="p-3 space-y-1 flex-1">
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Navigation
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/70"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.id === "failed" && failedCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-red-500/20 text-red-300 font-semibold">
                    {failedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* System Status Footer */}
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/40 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Backend API
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className={`w-2 h-2 rounded-full ${
                  health.status === "ok"
                    ? "bg-emerald-400"
                    : health.status === "checking"
                    ? "bg-amber-400 animate-pulse"
                    : "bg-red-400"
                }`}
              />
              <span
                className={
                  health.status === "ok"
                    ? "text-emerald-400"
                    : health.status === "checking"
                    ? "text-amber-300"
                    : "text-red-400"
                }
              >
                {health.status === "ok"
                  ? "Connected"
                  : health.status === "checking"
                  ? "Checking..."
                  : "Offline"}
              </span>
            </span>
          </div>
          <p className="text-[10px] text-slate-500 leading-relaxed">
            PostgreSQL • Redis/BullMQ • FastAPI • Gemini • Pinecone
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200/80 px-8 flex items-center justify-between sticky top-0 z-30">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {activeNav === "workspace"
                ? "Document Processing Workspace"
                : activeNav === "search"
                ? "Semantic Vector Search"
                : "Failed Jobs & Manual Review"}
            </h2>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500">
            {activeCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200/70 font-medium">
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                {activeCount} active job{activeCount > 1 ? "s" : ""} (auto-syncing)
              </span>
            )}
            <span>
              Total Indexed:{" "}
              <strong className="text-slate-900 tabular-nums">{pagination.total}</strong>
            </span>
          </div>
        </header>

        {/* Workspace Body */}
        <main className="p-8 space-y-6 max-w-[1600px] w-full mx-auto">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Total Documents</p>
                <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  {pagination.total}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Completed (Page)</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
                  {completedCount}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <FileCheck2 className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Active Queue</p>
                <p className="text-2xl font-bold text-blue-600 mt-1 tabular-nums">
                  {activeCount}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Failed Jobs</p>
                <p className="text-2xl font-bold text-red-600 mt-1 tabular-nums">
                  {failedCount}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
          </div>

          {activeNav === "search" ? (
            <div className="max-w-5xl mx-auto">
              <SemanticSearch onOpenDocument={(id) => setSelectedDocId(id)} expanded />
            </div>
          ) : (
            <div className="grid grid-cols-12 gap-6 items-start">
              {/* Left Column: Batch Upload + Semantic Search */}
              <div className="col-span-4 space-y-6">
                <UploadCard onUploaded={() => fetchDocs(true, 1)} />
                <SemanticSearch onOpenDocument={(id) => setSelectedDocId(id)} />
              </div>

              {/* Right Column: Data Table */}
              <div className="col-span-8">
                <DocumentList
                  documents={documents}
                  pagination={pagination}
                  loading={loading}
                  statusFilter={activeNav === "failed" ? "failed" : statusFilter}
                  keywordFilter={keywordFilter}
                  onKeywordChange={setKeywordFilter}
                  onStatusChange={(val) => {
                    if (activeNav === "failed") setActiveNav("workspace");
                    setStatusFilter(val);
                  }}
                  onPageChange={(nextPage) => fetchDocs(false, nextPage)}
                  onRefresh={() => fetchDocs(false, pagination.page)}
                  onSelectDocument={(id) => setSelectedDocId(id)}
                  onReprocess={handleReprocess}
                  selectedDocId={selectedDocId}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Document Inspector Modal */}
      <DocumentDetailsModal
        documentId={selectedDocId}
        onClose={() => setSelectedDocId(null)}
        onUpdated={() => fetchDocs(true, pagination.page)}
      />
    </div>
  );
}
