import React, { useState } from "react";
import {
  Search,
  Sparkles,
  Loader2,
  ArrowUpRight,
  AlertCircle,
  FileText,
  Receipt,
  Building2,
  Clock,
  Layers,
  X,
  SlidersHorizontal,
  Database,
  CheckCircle2,
} from "lucide-react";
import { searchDocuments } from "../api/documentsApi";

const QUICK_QUERIES = [
  "Invoice total and tax amount",
  "Supplier name and billing date",
  "Line items and unit prices",
  "Payment terms or overdue balance",
];

const FILE_TYPE_FILTERS = [
  { label: "All", value: "" },
  { label: "PDF", value: "pdf" },
  { label: "Excel", value: "xlsx" },
  { label: "CSV", value: "csv" },
  { label: "PNG", value: "png" },
  { label: "TIFF", value: "tiff" },
];

function highlightText(text, query) {
  if (!text || !query) return text;
  const words = query
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return text;

  const regex = new RegExp(`(${words.join("|")})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, i) =>
    regex.test(part) ? (
      <mark key={i} className="bg-teal-500/25 text-teal-200 px-1 py-0.5 rounded-sm font-semibold">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function SimilarityMeter({ score }) {
  if (typeof score !== "number") return null;
  const pct = Math.min(100, Math.max(0, Math.round(score * 100)));

  return (
    <div className="flex items-center gap-2.5">
      <div className="w-16 h-1.5 rounded-full bg-[#122428] overflow-hidden hidden sm:block">
        <div
          className="h-full rounded-full bg-teal-400 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-teal-500/30 bg-teal-500/15 text-teal-300 tabular-nums">
        {pct}%
        <span className="opacity-65 font-normal">({score.toFixed(3)})</span>
      </span>
    </div>
  );
}

export default function SemanticSearch({ onOpenDocument, expanded = false }) {
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState(expanded ? 10 : 5);
  const [fileTypeFilter, setFileTypeFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchResult, setSearchResult] = useState(null);
  const [expandedSnippets, setExpandedSnippets] = useState({});

  const runSearch = async (searchText, overrideFileType = fileTypeFilter) => {
    const trimmed = searchText.trim();
    if (!trimmed) {
      setError("Please enter a semantic search query.");
      return;
    }

    setLoading(true);
    setError("");
    setExpandedSnippets({});

    try {
      const data = await searchDocuments(trimmed, Number(topK) || 5, overrideFileType);
      setSearchResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    runSearch(query);
  };

  const handleQuickQuery = (q) => {
    setQuery(q);
    runSearch(q);
  };

  const handleTypePillClick = (nextType) => {
    setFileTypeFilter(nextType);
    if (query.trim()) {
      runSearch(query, nextType);
    }
  };

  const toggleSnippet = (key) => {
    setExpandedSnippets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const matches = searchResult?.matches || [];
  const avgScore =
    matches.length > 0
      ? matches.reduce((sum, m) => sum + (typeof m.score === "number" ? m.score : 0), 0) /
        matches.length
      : null;

  return (
    <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="p-5 bg-gradient-to-r from-[#0d1f23] via-[#0b181b] to-[#0b1518] border-b border-[#16282c]">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-300 flex items-center justify-center">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Semantic Knowledge Search</h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#112428] border border-[#1f3b41] text-teal-300">
                  <Database className="w-2.5 h-2.5" />
                  Pinecone
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Natural-language vector search across indexed document chunks
              </p>
            </div>
          </div>

          {searchResult?.duration_ms != null && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#071012] border border-[#1a2f34] text-[11px] text-teal-300 tabular-nums">
              <Clock className="w-3 h-3" />
              {searchResult.duration_ms} ms
            </span>
          )}
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask in natural language: e.g. 'cloud hosting invoice over $200'..."
              className="w-full pl-10 pr-8 py-2.5 text-xs bg-[#071012] text-slate-100 placeholder:text-slate-500 border border-[#1a2f34] rounded-xl focus:outline-none focus:border-teal-500/60 transition"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSearchResult(null);
                  setError("");
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-500 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
            aria-label="Top K results"
            className="px-3 py-2.5 text-xs border border-[#1a2f34] rounded-xl bg-[#071012] text-slate-200 focus:outline-none focus:border-teal-500/60"
          >
            <option value={3}>Top 3</option>
            <option value={5}>Top 5</option>
            <option value={10}>Top 10</option>
            <option value={20}>Top 20</option>
          </select>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 disabled:from-[#122226] disabled:to-[#122226] disabled:text-slate-500 text-slate-950 text-xs font-semibold px-4 py-2.5 rounded-xl transition cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search
          </button>
        </form>

        {/* Quick Queries + File Type Filter Pills */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 mr-1">Try:</span>
            {QUICK_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleQuickQuery(q)}
                className="px-2.5 py-1 rounded-full text-[11px] bg-[#081012] hover:bg-[#112428] text-slate-300 hover:text-teal-300 border border-[#1a2f34] transition cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {expanded && (
            <div className="flex items-center gap-1 bg-[#071012] p-1 rounded-xl border border-[#1a2f34]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 mx-1.5" />
              {FILE_TYPE_FILTERS.map((ft) => {
                const active = fileTypeFilter === ft.value;
                return (
                  <button
                    key={ft.label}
                    type="button"
                    onClick={() => handleTypePillClick(ft.value)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? "bg-teal-500/20 text-teal-300 border border-teal-500/30"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {ft.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Results Body */}
      <div className="p-5">
        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!searchResult && !error && !loading && (
          <div className={`text-center text-xs text-slate-500 ${expanded ? "py-12" : "py-6"}`}>
            <Sparkles className="w-7 h-7 mx-auto mb-2 text-teal-500/50" />
            Enter a query above to search indexed chunks by semantic similarity.
          </div>
        )}

        {loading && (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-teal-400" />
            <span>Querying Pinecone vector index...</span>
          </div>
        )}

        {searchResult && !loading && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#081012] border border-[#16282c] text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                <strong className="text-white">{matches.length}</strong> match
                {matches.length === 1 ? "" : "es"} for{" "}
                <strong className="text-teal-300">&ldquo;{searchResult.query}&rdquo;</strong>
              </span>
              {avgScore !== null && (
                <span className="text-[11px] tabular-nums">
                  Avg similarity: <strong className="text-white">{Math.round(avgScore * 100)}%</strong>
                </span>
              )}
            </div>

            {matches.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-[#1a2f34] rounded-xl">
                No matching chunks found.
              </div>
            ) : (
              <div className={`space-y-3 overflow-y-auto pr-1 ${expanded ? "max-h-[560px]" : "max-h-[380px]"}`}>
                {matches.map((match, idx) => {
                  const snippet =
                    match.fields?.chunk_text ||
                    match.fields?.text ||
                    match.metadata?.text ||
                    match.metadata?.chunk_text ||
                    "";
                  const docName =
                    match.document?.filename ||
                    match.fields?.title ||
                    match.documentId ||
                    "Unknown Document";
                  const inv = match.invoice;
                  const cardKey = match.id || idx;
                  const isExpandedSnippet = Boolean(expandedSnippets[cardKey]);

                  return (
                    <div
                      key={cardKey}
                      className="p-4 rounded-2xl border border-[#172b30] hover:border-teal-500/40 bg-[#081012] transition"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-[#112428] text-teal-300 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            #{idx + 1}
                          </span>
                          <div className="w-8 h-8 rounded-lg bg-[#0d1d20] border border-[#1a2f34] text-teal-400 flex items-center justify-center shrink-0 mt-0.5">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-xs font-semibold text-white truncate">{docName}</p>
                              {match.document?.file_type && (
                                <span className="px-1.5 py-0.5 rounded bg-[#112428] text-teal-300 text-[10px] font-semibold uppercase">
                                  {match.document.file_type}
                                </span>
                              )}
                              {match.page_number != null && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                                  <Layers className="w-3 h-3" />
                                  Page {match.page_number}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                              {match.id}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <SimilarityMeter score={match.score} />
                          {match.documentId && (
                            <button
                              type="button"
                              onClick={() => onOpenDocument(match.documentId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-teal-300 bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/30 transition cursor-pointer"
                            >
                              Review
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {inv && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-[#0b1518] border border-[#142529] text-[11px]">
                          {inv.invoice_number && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#112428] text-slate-200 font-medium">
                              <Receipt className="w-3 h-3 text-teal-400" />
                              {inv.invoice_number}
                            </span>
                          )}
                          {inv.supplier_name && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#112428] text-slate-300">
                              <Building2 className="w-3 h-3 text-slate-400" />
                              {inv.supplier_name}
                            </span>
                          )}
                          {inv.total != null && (
                            <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 font-semibold tabular-nums">
                              {inv.currency || "USD"} {inv.total}
                            </span>
                          )}
                        </div>
                      )}

                      {snippet && (
                        <div className="mt-2.5">
                          <p
                            className={`text-xs leading-relaxed text-slate-300 whitespace-pre-line bg-[#0b1518] pl-3 pr-2.5 py-2 rounded-r-xl border-l-2 border-teal-500/60 ${
                              isExpandedSnippet ? "" : "line-clamp-3"
                            }`}
                          >
                            {highlightText(snippet, searchResult.query)}
                          </p>
                          {snippet.length > 220 && (
                            <button
                              type="button"
                              onClick={() => toggleSnippet(cardKey)}
                              className="mt-1 text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
                            >
                              {isExpandedSnippet ? "Show less" : "Show full chunk"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
