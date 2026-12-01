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
} from "lucide-react";
import { searchDocuments } from "../api/documentsApi";

const QUICK_QUERIES = [
  "Invoice total and tax amount",
  "Supplier name and billing date",
  "Line items and unit prices",
  "Payment terms or overdue balance",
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
      <mark key={i} className="bg-violet-100 text-violet-900 px-0.5 rounded-xs font-medium">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function ScoreBadge({ score }) {
  if (typeof score !== "number") return null;
  const pct = Math.min(100, Math.max(0, Math.round(score * 100)));
  const color =
    pct >= 75
      ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
      : pct >= 50
      ? "bg-violet-50 text-violet-700 border-violet-200/80"
      : "bg-slate-100 text-slate-600 border-slate-200";

  return (
    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border tabular-nums ${color}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {pct}% match
      <span className="opacity-60 font-normal">({score.toFixed(3)})</span>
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

  const runSearch = async (searchText) => {
    const trimmed = searchText.trim();
    if (!trimmed) {
      setError("Please enter a semantic search query.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const data = await searchDocuments(trimmed, Number(topK) || 5, fileTypeFilter);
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

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
      {/* Header Banner */}
      <div className="p-5 bg-gradient-to-r from-violet-50/80 via-indigo-50/50 to-white border-b border-slate-200/70">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Semantic Vector Search</h2>
              <p className="text-xs text-slate-500">
                Natural-language similarity search via Pinecone + PostgreSQL invoice enrichment
              </p>
            </div>
          </div>

          {searchResult?.duration_ms != null && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-medium text-slate-600 tabular-nums">
              <Clock className="w-3 h-3 text-violet-500" />
              {searchResult.duration_ms} ms
            </span>
          )}
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask in natural language: e.g. 'cloud hosting invoice over $200'..."
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-white border border-slate-200 rounded-xl shadow-2xs focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-500 transition"
            />
          </div>

          {expanded && (
            <select
              value={fileTypeFilter}
              onChange={(e) => setFileTypeFilter(e.target.value)}
              aria-label="Filter by file type"
              className="px-3 py-2.5 text-xs border border-slate-200 rounded-xl bg-white text-slate-700 focus:outline-none focus:border-violet-500"
            >
              <option value="">All Types</option>
              <option value="pdf">PDF</option>
              <option value="xlsx">XLSX</option>
              <option value="csv">CSV</option>
              <option value="png">PNG</option>
              <option value="tiff">TIFF</option>
            </select>
          )}

          <select
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
            aria-label="Top K results"
            className="px-3 py-2.5 text-xs border border-slate-200 rounded-xl bg-white text-slate-700 focus:outline-none focus:border-violet-500"
          >
            <option value={3}>Top 3</option>
            <option value={5}>Top 5</option>
            <option value={10}>Top 10</option>
            <option value={20}>Top 20</option>
          </select>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition cursor-pointer disabled:cursor-not-allowed shadow-xs"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            Search
          </button>
        </form>

        {/* Quick Query Suggestions */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 mr-1">Try:</span>
          {QUICK_QUERIES.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleQuickQuery(q)}
              className="px-2.5 py-1 rounded-full text-[11px] bg-white/80 hover:bg-violet-100/70 text-slate-600 hover:text-violet-800 border border-slate-200/80 hover:border-violet-200 transition cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Results Body */}
      <div className="p-5">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!searchResult && !error && (
          <div className="py-8 text-center text-xs text-slate-400">
            <Sparkles className="w-7 h-7 mx-auto mb-2 text-violet-300" />
            Enter a query above to search across all indexed document chunks by meaning.
          </div>
        )}

        {searchResult && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 pb-1 border-b border-slate-100">
              <span>
                Results for{" "}
                <strong className="text-slate-800">&ldquo;{searchResult.query}&rdquo;</strong>
              </span>
              <span className="tabular-nums">
                {searchResult.matches?.length || 0} match
                {(searchResult.matches?.length || 0) === 1 ? "" : "es"}
                {searchResult.namespace ? ` • ns: ${searchResult.namespace}` : ""}
              </span>
            </div>

            {!searchResult.matches || searchResult.matches.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No matching chunks found in Pinecone for this query.
              </div>
            ) : (
              <div
                className={`space-y-3 overflow-y-auto pr-1 ${
                  expanded ? "max-h-[580px]" : "max-h-[380px]"
                }`}
              >
                {searchResult.matches.map((match, idx) => {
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

                  return (
                    <div
                      key={match.id || idx}
                      className="p-4 rounded-xl border border-slate-200/90 hover:border-violet-300 bg-slate-50/40 hover:bg-white transition-all shadow-2xs"
                    >
                      {/* Top Row: Document Title + Score + Open Button */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {docName}
                              </p>
                              {match.document?.file_type && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-semibold uppercase">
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

                        <div className="flex items-center gap-2 shrink-0">
                          <ScoreBadge score={match.score} />
                          {match.documentId && (
                            <button
                              type="button"
                              onClick={() => onOpenDocument(match.documentId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition cursor-pointer"
                            >
                              Inspect
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Enriched PostgreSQL Invoice Metadata Pills */}
                      {inv && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                          {inv.invoice_number && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-medium">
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
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/70 text-emerald-800 font-semibold tabular-nums">
                              {inv.currency || "USD"} {inv.total}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Highlighted Chunk Snippet */}
                      {snippet && (
                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 whitespace-pre-line line-clamp-4 bg-white p-3 rounded-lg border border-slate-200/70">
                          {highlightText(snippet, searchResult.query)}
                        </p>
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
