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
    return <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
  if (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp") ||
    lower.endsWith(".tiff") ||
    lower.endsWith(".tif")
  ) {
    return <ImageIcon className="w-4 h-4 text-violet-600 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-indigo-600 shrink-0" />;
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
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center">
            <UploadCloud className="w-4.5 h-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Batch Document Upload</h2>
            <p className="text-xs text-slate-500">
              PDF, JPG, PNG, TIFF, XLSX, XLS, CSV (max 20 MB/file)
            </p>
          </div>
        </div>
        {selectedFiles.length > 0 && (
          <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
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
              ? "border-indigo-500 bg-indigo-50/70 scale-[0.99]"
              : "border-slate-200 hover:border-indigo-400 bg-slate-50/60 hover:bg-slate-50"
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-white border border-slate-200 shadow-2xs flex items-center justify-center mb-2.5">
            <UploadCloud
              className={`w-5 h-5 ${dragActive ? "text-indigo-600" : "text-slate-400"}`}
            />
          </div>
          <span className="text-sm font-medium text-slate-700">
            Drop files here or <span className="text-indigo-600">browse computer</span>
          </span>
          <span className="text-[11px] text-slate-400 mt-1">
            Supports multi-file selection &amp; automatic SHA-256 deduplication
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
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/70 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {getFileIcon(file.name)}
                  <span className="font-medium text-slate-700 truncate">{file.name}</span>
                  <span className="text-slate-400 shrink-0 tabular-nums">
                    ({(file.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  disabled={uploading}
                  className="p-1 text-slate-400 hover:text-red-600 rounded transition cursor-pointer"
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
          className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium py-2.5 px-4 rounded-xl transition cursor-pointer disabled:cursor-not-allowed shadow-2xs"
        >
          {uploading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Uploading {selectedFiles.length} file{selectedFiles.length > 1 ? "s" : ""}...
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4" />
              Upload &amp; Process{" "}
              {selectedFiles.length > 0 ? `(${selectedFiles.length})` : ""}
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
                  ? "bg-red-50 border-red-200 text-red-700"
                  : item.type === "info"
                  ? "bg-amber-50 border-amber-200 text-amber-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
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
