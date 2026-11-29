import React, { useRef, useState } from "react";
import { UploadCloud, FileText, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { uploadDocument } from "../api/documentsApi";

export default function UploadCard({ onUploaded }) {
  const inputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    setFeedback(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setFeedback({ type: "error", message: "Please choose a file first." });
      return;
    }

    setUploading(true);
    setFeedback(null);

    try {
      const result = await uploadDocument(selectedFile);
      setFeedback({
        type: result.duplicate ? "info" : "success",
        message:
          result.message ||
          (result.duplicate
            ? "Duplicate file detected. Existing record returned."
            : "File uploaded and queued for processing."),
        jobId: result.jobId,
        docId: result.document?.id,
      });
      setSelectedFile(null);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
      if (onUploaded) {
        onUploaded(result);
      }
    } catch (err) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
      <div className="flex items-center gap-2.5 mb-4">
        <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
          <UploadCloud className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-800">Upload Document</h2>
          <p className="text-xs text-slate-500">
            SHA-256 deduplication, BullMQ queue, Gemini extraction &amp; Pinecone indexing
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-lg p-5 cursor-pointer transition bg-slate-50/60">
          <FileText className="w-7 h-7 text-slate-400 mb-1.5" />
          <span className="text-sm font-medium text-slate-700">
            {selectedFile ? selectedFile.name : "Click to select a PDF, image, or document"}
          </span>
          <span className="text-xs text-slate-400 mt-0.5">
            {selectedFile
              ? `${(selectedFile.size / 1024).toFixed(1)} KB`
              : "Any supported file type"}
          </span>
          <input
            ref={inputRef}
            type="file"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        <button
          type="submit"
          disabled={uploading || !selectedFile}
          className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-medium py-2.5 px-4 rounded-lg transition cursor-pointer disabled:cursor-not-allowed"
        >
          {uploading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Uploading &amp; Queueing...
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4" />
              Upload &amp; Process
            </>
          )}
        </button>
      </form>

      {feedback && (
        <div
          className={`mt-3.5 p-3 rounded-lg text-xs flex items-start gap-2 border ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-700"
              : feedback.type === "info"
              ? "bg-amber-50 border-amber-200 text-amber-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <p className="font-medium">{feedback.message}</p>
            {feedback.jobId && <p className="text-[11px] opacity-80">Job ID: {feedback.jobId}</p>}
          </div>
        </div>
      )}
    </div>
  );
}