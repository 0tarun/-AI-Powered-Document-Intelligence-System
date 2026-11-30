import React, { useState } from "react";
import { Search, Sparkles, Loader2, ArrowUpRight, AlertCircle } from "lucide-react";
import { searchDocuments } from "../api/documentsApi";

export default function SemanticSearch({ onOpenDocument }) {
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchResult, setSearchResult] = useState(null);

  const handleSearch = async (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Please enter a search query.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const data = await searchDocuments(trimmed, Number(topK) || 5);
      setSearchResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-9 h-9 rounded-xl bg-violet-50 border border-violet-100 text-violet-600 flex items-center justify-center">
          <Sparkles className="w-4.5 h-4.5" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Semantic Vector Search</h2>
          <p className="text-xs text-slate-500">
            Natural language search across Pinecone embeddings &amp; PostgreSQL
          </p>
        </div>
      </div>

      <form onSubmit={handleSearch} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g., invoice total over $500, ACME Corp..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 transition"
          />
        </div>

        <select
          value={topK}
          onChange={(e) => setTopK(Number(e.target.value))}
          aria-label="Top K results"
          className="px-2.5 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 text-slate-700 focus:outline-none focus:border-violet-500"
        >
          <option value={3}>Top 3</option>
          <option value={5}>Top 5</option>
          <option value={10}>Top 10</option>
        </select>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 bg-violet-600 hover:bg-violet-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium px-3.5 py-2 rounded-xl transition cursor-pointer disabled:cursor-not-allowed shadow-2xs"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          Search
        </button>
      </form>

      {error && (
        <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {searchResult && (
        <div className="mt-4 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              Query: <strong className="text-slate-700">&ldquo;{searchResult.query}&rdquo;</strong>
            </span>
            <span>
              {searchResult.matches?.length || 0} match
              {(searchResult.matches?.length || 0) === 1 ? "" : "es"}
              {searchResult.namespace ? ` • ns: ${searchResult.namespace}` : ""}
            </span>
          </div>

          {!searchResult.matches || searchResult.matches.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No matching document chunks found.
            </div>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {searchResult.matches.map((match, idx) => {
                const snippet =
                  match.fields?.chunk_text ||
                  match.fields?.text ||
                  match.metadata?.text ||
                  match.metadata?.chunk_text ||
                  "";
                const score =
                  typeof match.score === "number" ? match.score.toFixed(3) : null;
                const docName =
                  match.document?.filename ||
                  match.fields?.title ||
                  match.documentId ||
                  "Unknown Document";

                return (
                  <div
                    key={match.id || idx}
                    className="p-3 rounded-xl border border-slate-200/80 hover:border-violet-300 bg-slate-50/50 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 truncate">{docName}</p>
                        <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                          {match.id}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {score !== null && (
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded-md bg-violet-50 text-violet-700 border border-violet-200/70 tabular-nums">
                            {score}
                          </span>
                        )}
                        {match.documentId && (
                          <button
                            type="button"
                            onClick={() => onOpenDocument(match.documentId)}
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                          >
                            Open
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {snippet && (
                      <p className="mt-2 text-[11px] leading-relaxed text-slate-600 whitespace-pre-line line-clamp-3 bg-white p-2.5 rounded-lg border border-slate-100">
                        {snippet}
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
  );
}
