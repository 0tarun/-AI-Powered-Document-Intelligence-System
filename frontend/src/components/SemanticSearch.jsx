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
      <mark
        key={i}
        className="bg-violet-100/90 text-violet-900 px-1 py-0.5 rounded-sm font-semibold"
      >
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

  const palette =
    pct >= 75
      ? {
          badge: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
          bar: "bg-emerald-500",
        }
      : pct >= 50
      ? {
          badge: "bg-violet-50 text-violet-700 border-violet-200/80",
          bar: "bg-violet-500",
        }
      : {
          badge: "bg-amber-50 text-amber-700 border-amber-200/80",
          bar: "bg-amber-500",
        };

  return (
    <div className="flex items-center gap-2.5">
      <div className="w-16 h-1.5 rounded-full bg-slate-200/80 overflow-hidden hidden sm:block">
        <div
          className={`h-full rounded-full transition-all duration-300 ${palette.bar}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${palette.badge}`}
      >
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
    <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
      {/* Hero / Search Header */}
      <div
        className={`relative border-b border-slate-200/80 ${
          expanded
            ? "p-7 bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white"
            : "p-5 bg-gradient-to-br from-violet-50/90 via-indigo-50/50 to-white"
        }`}
      >
        {/* Top Header Row */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-sm ${
                expanded
                  ? "bg-white/10 border border-white/15 text-violet-200 backdrop-blur-xs"
                  : "bg-gradient-to-br from-violet-600 to-indigo-600 text-white"
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  className={`font-bold tracking-tight ${
                    expanded ? "text-base text-white" : "text-sm text-slate-900"
                  }`}
                >
                  Semantic Vector Search
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    expanded
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                      : "bg-violet-100 text-violet-700"
                  }`}
                >
                  <Database className="w-2.5 h-2.5" />
                  Pinecone + Postgres
                </span>
              </div>
              <p className={`text-xs mt-0.5 ${expanded ? "text-slate-300" : "text-slate-500"}`}>
                Search documents by meaning, financial context, or vendor concepts
              </p>
            </div>
          </div>

          {searchResult?.duration_ms != null && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium tabular-nums ${
                expanded
                  ? "bg-white/10 text-slate-200 border border-white/15"
                  : "bg-white border border-slate-200 text-slate-600"
              }`}
            >
              <Clock className="w-3 h-3 text-violet-400" />
              {searchResult.duration_ms} ms
            </span>
          )}
        </div>

        {/* Command-style Search Input */}
        <form onSubmit={handleSearch} className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                expanded ? "text-slate-400" : "text-slate-400"
              }`}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask in natural language: e.g. 'cloud hosting invoice over $200'..."
              className={`w-full pl-10 pr-9 text-xs rounded-xl transition focus:outline-none focus:ring-2 ${
                expanded
                  ? "py-3 bg-white text-slate-900 placeholder:text-slate-400 border border-white/20 shadow-lg focus:ring-violet-400/50"
                  : "py-2.5 bg-white text-slate-900 border border-slate-200 shadow-2xs focus:ring-violet-500/25 focus:border-violet-500"
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSearchResult(null);
                  setError("");
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
            aria-label="Top K results"
            className={`px-3 text-xs rounded-xl focus:outline-none cursor-pointer ${
              expanded
                ? "py-3 bg-white/10 text-white border border-white/20 backdrop-blur-xs [&>option]:text-slate-900"
                : "py-2.5 bg-white text-slate-700 border border-slate-200"
            }`}
          >
            <option value={3}>Top 3</option>
            <option value={5}>Top 5</option>
            <option value={10}>Top 10</option>
            <option value={20}>Top 20</option>
          </select>

          <button
            type="submit"
            disabled={loading}
            className={`inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl transition cursor-pointer disabled:cursor-not-allowed shadow-sm ${
              expanded
                ? "px-5 py-3 bg-violet-500 hover:bg-violet-400 disabled:bg-slate-600 text-white"
                : "px-4 py-2.5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300 text-white"
            }`}
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            Search
          </button>
        </form>

        {/* Filter Pills (Expanded) + Quick Query Suggestions */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-[11px] mr-1 ${expanded ? "text-slate-400" : "text-slate-400"}`}>
              Try:
            </span>
            {QUICK_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleQuickQuery(q)}
                className={`px-2.5 py-1 rounded-full text-[11px] transition cursor-pointer border ${
                  expanded
                    ? "bg-white/10 hover:bg-white/20 text-slate-200 border-white/15"
                    : "bg-white/90 hover:bg-violet-100/80 text-slate-600 hover:text-violet-800 border-slate-200/80 hover:border-violet-200"
                }`}
              >
                {q}
              </button>
            ))}
          </div>

          {expanded && (
            <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl border border-white/15">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-300 mx-1.5" />
              {FILE_TYPE_FILTERS.map((ft) => {
                const active = fileTypeFilter === ft.value;
                return (
                  <button
                    key={ft.label}
                    type="button"
                    onClick={() => handleTypePillClick(ft.value)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-300 hover:text-white hover:bg-white/10"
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
      <div className={expanded ? "p-6 bg-slate-50/40" : "p-5"}>
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!searchResult && !error && !loading && (
          <div
            className={`text-center text-xs text-slate-400 ${
              expanded ? "py-14" : "py-8"
            }`}
          >
            <div className="w-12 h-12 rounded-2xl bg-violet-50 border border-violet-100 text-violet-500 flex items-center justify-center mx-auto mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700">
              Ready to search your document knowledge base
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              Type any phrase or click a suggestion above to retrieve semantically ranked document
              chunks and enriched invoice records.
            </p>
          </div>
        )}

        {loading && (
          <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-violet-600" />
            <span>Embedding query &amp; searching Pinecone vector index...</span>
          </div>
        )}

        {searchResult && !loading && (
          <div className="space-y-4">
            {/* Result Summary Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>
                  Showing <strong className="text-slate-900">{matches.length}</strong> semantic
                  match{matches.length === 1 ? "" : "es"} for{" "}
                  <strong className="text-violet-700">&ldquo;{searchResult.query}&rdquo;</strong>
                </span>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                {avgScore !== null && (
                  <span>
                    Avg similarity:{" "}
                    <strong className="text-slate-800">{Math.round(avgScore * 100)}%</strong>
                  </span>
                )}
                {searchResult.namespace && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono">
                    ns: {searchResult.namespace}
                  </span>
                )}
              </div>
            </div>

            {matches.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl bg-white">
                No matching chunks found in Pinecone for this query
                {fileTypeFilter ? ` with type '${fileTypeFilter.toUpperCase()}'` : ""}.
              </div>
            ) : (
              <div
                className={`space-y-3 overflow-y-auto pr-1 ${
                  expanded ? "max-h-[600px]" : "max-h-[400px]"
                }`}
              >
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
                      className="group p-4 rounded-2xl border border-slate-200/90 hover:border-violet-300 bg-white hover:shadow-sm transition-all"
                    >
                      {/* Top Row: Rank + Document Title + Score + Inspect */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 group-hover:bg-violet-100 text-slate-600 group-hover:text-violet-700 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums transition">
                            #{idx + 1}
                          </span>
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {docName}
                              </p>
                              {match.document?.file_type && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/70 text-slate-700 text-[10px] font-semibold uppercase">
                                  {match.document.file_type}
                                </span>
                              )}
                              {match.page_number != null && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                  <Layers className="w-3 h-3" />
                                  Page {match.page_number}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                              {match.id}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <SimilarityMeter score={match.score} />
                          {match.documentId && (
                            <button
                              type="button"
                              onClick={() => onOpenDocument(match.documentId)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-indigo-600 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200/70 hover:border-indigo-600 transition cursor-pointer"
                            >
                              Inspect
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Enriched PostgreSQL Invoice Metadata Bar */}
                      {inv && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-200/60 text-[11px]">
                          {inv.invoice_number && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                              <Receipt className="w-3 h-3 text-indigo-500" />
                              {inv.invoice_number}
                            </span>
                          )}
                          {inv.supplier_name && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                              <Building2 className="w-3 h-3 text-slate-400" />
                              {inv.supplier_name}
                            </span>
                          )}
                          {inv.total != null && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/70 text-emerald-800 font-bold tabular-nums">
                              {inv.currency || "USD"} {inv.total}
                            </span>
                          )}
                          {inv.review_status && (
                            <span className="ml-auto text-[10px] uppercase font-semibold text-slate-500">
                              {inv.review_status}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Highlighted Chunk Snippet */}
                      {snippet && (
                        <div className="mt-3">
                          <p
                            className={`text-xs leading-relaxed text-slate-600 whitespace-pre-line bg-slate-50/50 pl-3.5 pr-3 py-2.5 rounded-r-xl border-l-2 border-violet-400 ${
                              isExpandedSnippet ? "" : "line-clamp-3"
                            }`}
                          >
                            {highlightText(snippet, searchResult.query)}
                          </p>
                          {snippet.length > 220 && (
                            <button
                              type="button"
                              onClick={() => toggleSnippet(cardKey)}
                              className="mt-1 text-[11px] font-medium text-violet-600 hover:text-violet-800 cursor-pointer"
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
