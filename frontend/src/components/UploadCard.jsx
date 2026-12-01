import React, { useRef, useState } from "react";
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  FileSpreadsheet,
  Image as ImageIcon,
} from "lucide-react";
import { uploadDocument } from "../api/documentsApi";

const ACCEPTED_EXTENSIONS = ".pdf,.png,.jpg,.jpeg,.webp,.tiff,.tif,.csv,.xlsx,.xls";

function getFileIcon(name) {
  const lower = (name || "").toLowerCase();
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv")) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />;
  }
  if (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp") ||
    lower.endsWith(".tiff") ||
    lower.endsWith(".tif")
  ) {
    return <ImageIcon className="w-4 h-4 text-teal-400 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-sky-400 shrink-0" />;
}

export default function UploadCard({ onUploaded }) {
  const inputRef = useRef(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState([]);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setSelectedFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}`));
      const uniqueNew = incoming.filter((f) => !existingKeys.has(`${f.name}-${f.size}`));
      return [...prev, ...uniqueNew];
    });
    setResults([]);
  };

  const handleFileChange = (e) => {
    addFiles(e.target.files);
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer?.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeFile = (index) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (selectedFiles.length === 0) return;

    setUploading(true);
    setResults([]);

    const uploadOutcomes = [];
    let anySuccess = false;

    for (const file of selectedFiles) {
      try {
        const res = await uploadDocument(file);
        anySuccess = true;
        uploadOutcomes.push({
          filename: file.name,
          type: res.duplicate ? "info" : "success",
          message:
            res.message ||
            (res.duplicate
              ? "Duplicate file detected. Existing record returned."
              : "Uploaded and queued for processing."),
          jobId: res.jobId,
        });
      } catch (err) {
        uploadOutcomes.push({
          filename: file.name,
          type: "error",
          message: err.message,
        });
      }
    }

    setResults(uploadOutcomes);
    setSelectedFiles([]);
    setUploading(false);

    if (anySuccess && onUploaded) {
      onUploaded();
    }
  };

  return (
    <div className="bg-[#0b1518] border border-[#172b30] rounded-2xl p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-300 flex items-center justify-center">
            <UploadCloud className="w-4.5 h-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Document Intake</h2>
            <p className="text-xs text-slate-400">
              PDF, JPG, PNG, TIFF, XLSX, XLS, CSV (max 20 MB)
            </p>
          </div>
        </div>
        {selectedFiles.length > 0 && (
          <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
            {selectedFiles.length} queued
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <label
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-6 cursor-pointer transition-all ${
            dragActive
              ? "border-teal-400 bg-teal-500/10 scale-[0.99]"
              : "border-[#1d353b] hover:border-teal-500/50 bg-[#081012] hover:bg-[#0c181b]"
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-[#0f2024] border border-[#1f3b41] flex items-center justify-center mb-2.5">
            <UploadCloud
              className={`w-5 h-5 ${dragActive ? "text-teal-300" : "text-slate-400"}`}
            />
          </div>
          <span className="text-xs font-medium text-slate-200">
            Drop files here or <span className="text-teal-400">browse computer</span>
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            Multi-file batch upload &amp; SHA-256 deduplication
          </span>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS}
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {selectedFiles.length > 0 && (
          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
            {selectedFiles.map((file, idx) => (
              <div
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#081012] border border-[#16282c] text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {getFileIcon(file.name)}
                  <span className="font-medium text-slate-200 truncate">{file.name}</span>
                  <span className="text-slate-500 shrink-0 tabular-nums">
                    ({(file.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  disabled={uploading}
                  className="p-1 text-slate-500 hover:text-red-400 rounded transition cursor-pointer"
                  title="Remove file"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={uploading || selectedFiles.length === 0}
          className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 disabled:from-[#122226] disabled:to-[#122226] disabled:text-slate-500 text-slate-950 text-xs font-semibold py-2.5 px-4 rounded-xl transition cursor-pointer disabled:cursor-not-allowed shadow-sm"
        >
          {uploading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Uploading {selectedFiles.length} file{selectedFiles.length > 1 ? "s" : ""}...
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4" />
              Upload &amp; Process {selectedFiles.length > 0 ? `(${selectedFiles.length})` : ""}
            </>
          )}
        </button>
      </form>

      {results.length > 0 && (
        <div className="mt-3.5 space-y-1.5 max-h-40 overflow-y-auto pr-1">
          {results.map((item, idx) => (
            <div
              key={idx}
              className={`p-2.5 rounded-xl text-xs flex items-start gap-2 border ${
                item.type === "error"
                  ? "bg-red-500/10 border-red-500/30 text-red-300"
                  : item.type === "info"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                  : "bg-teal-500/10 border-teal-500/30 text-teal-200"
              }`}
            >
              {item.type === "error" ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate">{item.filename}</p>
                <p className="text-[11px] opacity-90">{item.message}</p>
                {item.jobId && (
                  <p className="text-[10px] font-mono opacity-75 mt-0.5">Job #{item.jobId}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
