import React, { useCallback, useEffect, useState } from "react";
import {
  Home,
  Inbox,
  FileText,
  Sparkles,
  AlertTriangle,
  Activity,
  Bell,
  Sun,
  UserCircle2,
  Cpu,
  Layers,
  FileCheck2,
  Clock,
  AlertCircle,
} from "lucide-react";
import {
  checkHealth,
  deleteDocument,
  listDocuments,
  reprocessDocument,
} from "./api/documentsApi";
import UploadCard from "./components/UploadCard";
import DocumentList from "./components/DocumentList";
import SemanticSearch from "./components/SemanticSearch";
import DocumentReviewView from "./components/DocumentReviewView";

const NAV_ITEMS = [
  { id: "workspace", label: "Home", icon: Home },
  { id: "intake", label: "Intake", icon: Inbox },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "search", label: "Knowledge", icon: Sparkles },
  { id: "failed", label: "Failed / Review", icon: AlertTriangle },
];

export default function App() {
  const [activeNav, setActiveNav] = useState("documents");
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

  const handleDelete = async (docId) => {
    try {
      await deleteDocument(docId);
      if (selectedDocId === docId) setSelectedDocId(null);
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

  const breadcrumbSection = selectedDocId
    ? "Review"
    : NAV_ITEMS.find((n) => n.id === activeNav)?.label || "Documents";

  return (
    <div className="min-h-screen bg-[#060d0f] text-slate-100 flex relative overflow-x-hidden">
      {/* Subtle ambient teal glow matching reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -left-32 w-96 h-96 rounded-full bg-teal-500/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 right-0 w-96 h-96 rounded-full bg-emerald-500/5 blur-3xl"
      />

      {/* Left Sidebar matching reference */}
      <aside className="w-56 bg-[#071012] border-r border-[#142529] flex flex-col shrink-0 sticky top-0 h-screen z-20">
        {/* Brand Logo */}
        <div className="px-5 h-16 flex items-center gap-2.5 border-b border-[#142529]">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-400 to-emerald-500 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-teal-500/20">
            <Cpu className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white tracking-tight">DocIntel</h1>
            <p className="text-[10px] text-teal-400/80 font-medium">AI Studio</p>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id && !selectedDocId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedDocId(null);
                  setActiveNav(item.id);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-teal-500/20 to-emerald-500/10 text-teal-300 border border-teal-500/30 shadow-sm"
                    : "text-slate-400 hover:text-slate-100 hover:bg-[#0d1b1e]"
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

        {/* System Status Card matching bottom-left of reference */}
        <div className="p-3 m-3 rounded-2xl bg-[#0b1619] border border-[#162a2f] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-200">System Status</span>
            <Activity className="w-3.5 h-3.5 text-teal-400" />
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">
              {health.status === "ok"
                ? "All systems operational"
                : health.status === "checking"
                ? "Checking..."
                : "Backend offline"}
            </span>
            <span
              className={`w-2 h-2 rounded-full ${
                health.status === "ok"
                  ? "bg-emerald-400 shadow-sm shadow-emerald-400"
                  : health.status === "checking"
                  ? "bg-amber-400 animate-pulse"
                  : "bg-red-400"
              }`}
            />
          </div>

          <div className="pt-2 border-t border-[#142529] flex items-center justify-between">
            <span className="text-[10px] text-slate-500">Total Indexed</span>
            <span className="text-xs font-bold text-white tabular-nums">{pagination.total}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Breadcrumb Bar matching reference */}
        <header className="h-14 bg-[#071012]/90 backdrop-blur-md border-b border-[#142529] px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>Intelligent Automation</span>
            <span className="text-slate-600">&gt;</span>
            <span>Document Intelligence</span>
            <span className="text-slate-600">&gt;</span>
            <span className="text-teal-400 font-semibold">{breadcrumbSection}</span>
          </div>

          <div className="flex items-center gap-3">
            {activeCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[11px] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                {activeCount} processing
              </span>
            )}

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0b1619] border border-[#182e33] text-[11px]">
              <span className="text-slate-400">AI Model</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="font-semibold text-white">gemini-3.8-flash</span>
            </div>

            <button
              type="button"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#0d1c20] transition"
              title="Theme"
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#0d1c20] transition"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
            </button>
            <UserCircle2 className="w-6 h-6 text-slate-400" />
          </div>
        </header>

        {/* Workspace Body */}
        <main className="p-6 space-y-5 max-w-[1600px] w-full mx-auto flex-1">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {selectedDocId ? (
            <DocumentReviewView
              documentId={selectedDocId}
              onBack={() => setSelectedDocId(null)}
              onUpdated={() => fetchDocs(true, pagination.page)}
              onDeleted={() => {
                setSelectedDocId(null);
                fetchDocs(true, pagination.page);
              }}
            />
          ) : activeNav === "search" ? (
            <div className="max-w-5xl mx-auto">
              <SemanticSearch onOpenDocument={(id) => setSelectedDocId(id)} expanded />
            </div>
          ) : activeNav === "intake" ? (
            <div className="max-w-2xl mx-auto">
              <UploadCard
                onUploaded={() => {
                  fetchDocs(true, 1);
                }}
              />
            </div>
          ) : activeNav === "documents" ? (
            <DocumentList
              documents={documents}
              pagination={pagination}
              loading={loading}
              statusFilter={statusFilter}
              keywordFilter={keywordFilter}
              onKeywordChange={setKeywordFilter}
              onStatusChange={setStatusFilter}
              onPageChange={(nextPage) => fetchDocs(false, nextPage)}
              onRefresh={() => fetchDocs(false, pagination.page)}
              onSelectDocument={(id) => setSelectedDocId(id)}
              onReprocess={handleReprocess}
              onDelete={handleDelete}
              selectedDocId={selectedDocId}
            />
          ) : activeNav === "failed" ? (
            <DocumentList
              documents={documents}
              pagination={pagination}
              loading={loading}
              statusFilter="failed"
              keywordFilter={keywordFilter}
              onKeywordChange={setKeywordFilter}
              onStatusChange={() => {}}
              onPageChange={(nextPage) => fetchDocs(false, nextPage)}
              onRefresh={() => fetchDocs(false, pagination.page)}
              onSelectDocument={(id) => setSelectedDocId(id)}
              onReprocess={handleReprocess}
              onDelete={handleDelete}
              selectedDocId={selectedDocId}
            />
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-4 gap-4">
                <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Total Documents</p>
                    <p className="text-2xl font-bold text-white mt-1 tabular-nums">
                      {pagination.total}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#112428] text-teal-300 flex items-center justify-center">
                    <Layers className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Completed (Page)</p>
                    <p className="text-2xl font-bold text-teal-400 mt-1 tabular-nums">
                      {completedCount}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-teal-500/15 text-teal-400 flex items-center justify-center">
                    <FileCheck2 className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Active Queue</p>
                    <p className="text-2xl font-bold text-sky-400 mt-1 tabular-nums">
                      {activeCount}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Failed Jobs</p>
                    <p className="text-2xl font-bold text-red-400 mt-1 tabular-nums">
                      {failedCount}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-5 items-start">
                <div className="col-span-4 space-y-5">
                  <UploadCard onUploaded={() => fetchDocs(true, 1)} />
                  <SemanticSearch onOpenDocument={(id) => setSelectedDocId(id)} />
                </div>

                <div className="col-span-8">
                  <DocumentList
                    documents={documents}
                    pagination={pagination}
                    loading={loading}
                    statusFilter={statusFilter}
                    keywordFilter={keywordFilter}
                    onKeywordChange={setKeywordFilter}
                    onStatusChange={setStatusFilter}
                    onPageChange={(nextPage) => fetchDocs(false, nextPage)}
                    onRefresh={() => fetchDocs(false, pagination.page)}
                    onSelectDocument={(id) => setSelectedDocId(id)}
                    onReprocess={handleReprocess}
                    onDelete={handleDelete}
                    selectedDocId={selectedDocId}
                  />
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
