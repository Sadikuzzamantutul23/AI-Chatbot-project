import { useEffect, useRef, useState } from "react";
import { Download, FileImage, FileText, LoaderCircle, Paperclip, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import apiError from "../../../utils/apiError";
import { deleteFile, downloadFile, listFiles, uploadFile } from "../services/files";
import formatFileSize from "../utils/formatFileSize";

const iconProps = { size: 18, strokeWidth: 1.75, "aria-hidden": true };
const acceptedTypes = ".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.gif,.webp";

export default function FileManager({ open, onClose, onAttach, onFileDeleted, onUploaded }) {
  const [files, setFiles] = useState(null);
  const loading = files === null;
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    listFiles()
      .then((data) => {
        if (!active) return;
        setFiles(data);
        setError("");
      })
      .catch((requestError) => {
        if (!active) return;
        setFiles([]);
        setError(apiError(requestError));
      });
    return () => { active = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleUpload = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;

    const filesToUpload = selected;

    setUploading(true);
    setError("");
    const uploaded = [];
    let uploadError = null;
    try {
      for (const file of filesToUpload) {
        try {
          uploaded.push(await uploadFile(file));
        } catch (requestError) {
          uploadError = requestError;
          break;
        }
      }
      setFiles((current) => [...uploaded, ...current]);
      onUploaded?.(uploaded);
      if (uploaded.length) toast.success(`${uploaded.length} file${uploaded.length === 1 ? "" : "s"} uploaded`);
      if (uploadError) {
        const message = apiError(uploadError);
        setError(message);
        toast.error(message);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (file) => {
    setBusyId(file.id);
    setError("");
    try {
      await deleteFile(file.id);
      setFiles((current) => current.filter((item) => item.id !== file.id));
      onFileDeleted?.(file.id);
      setConfirmId(null);
      toast.success("File deleted");
    } catch (requestError) {
      setError(apiError(requestError));
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (file) => {
    setBusyId(file.id);
    try {
      const blob = await downloadFile(file.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(apiError(requestError));
    } finally {
      setBusyId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-scrim p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="flex max-h-[min(740px,90dvh)] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="files-title">
        <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2 className="m-0 text-base font-semibold text-ink" id="files-title">Your files</h2>
            <p className="mb-0 mt-1 text-xs text-ink-muted">Private to your account · PDF, text, CSV, and images up to 20 MB</p>
          </div>
          <button className="grid size-9 place-items-center rounded-lg text-ink-muted hover:bg-surface-hover" aria-label="Close file manager" onClick={onClose}><X {...iconProps} /></button>
        </header>

        <div className="flex items-center justify-between gap-3 px-5 py-3">
          <span className="text-xs font-medium text-ink-secondary">{files?.length ?? 0} stored files</span>
          <input ref={inputRef} type="file" className="hidden" accept={acceptedTypes} multiple onChange={handleUpload} aria-label="Choose files to upload" />
          <button className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent-strong px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50" onClick={() => inputRef.current?.click()} disabled={uploading || loading} title="Upload files">
            {uploading ? <LoaderCircle {...iconProps} className="animate-spin" /> : <Upload {...iconProps} />}
            {uploading ? "Uploading…" : "Upload files"}
          </button>
        </div>

        {error && <p className="mx-5 mb-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">{error}</p>}

        <div className="min-h-0 flex-1 overflow-y-auto border-t border-border">
          {loading ? <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted"><LoaderCircle {...iconProps} className="animate-spin" />Loading files…</div> : files.length ? (
            <ul className="m-0 divide-y divide-border p-0">
              {files.map((file) => (
                <li className="flex items-center gap-3 px-5 py-3" key={file.id}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-strong">
                    {file.content_type.startsWith("image/") ? <FileImage {...iconProps} /> : <FileText {...iconProps} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-xs font-semibold text-ink-secondary" title={file.filename}>{file.filename}</strong>
                    <span className="text-[11px] text-ink-muted">{file.content_type} · {formatFileSize(file.size_bytes)}</span>
                  </span>
                  {onAttach && <button className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-accent-strong" aria-label={`Attach ${file.filename}`} title="Attach to message" onClick={() => { onAttach(file); toast.success("Added to the message"); }}><Paperclip {...iconProps} /></button>}
                  <button className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-hover" aria-label={`Download ${file.filename}`} title="Download" onClick={() => handleDownload(file)} disabled={busyId === file.id}><Download {...iconProps} /></button>
                  {confirmId === file.id ? (
                    <span className="flex items-center gap-1 text-[11px]"><button className="rounded px-1.5 py-1 text-danger hover:bg-danger-soft" onClick={() => handleDelete(file)} disabled={busyId === file.id}>{busyId === file.id ? "Deleting…" : "Confirm"}</button><button className="rounded px-1.5 py-1 text-ink-muted hover:bg-surface-hover" onClick={() => setConfirmId(null)}>Cancel</button></span>
                  ) : <button className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger" aria-label={`Delete ${file.filename}`} title="Delete" onClick={() => setConfirmId(file.id)}><Trash2 {...iconProps} /></button>}
                </li>
              ))}
            </ul>
          ) : <div className="grid min-h-48 place-items-center px-5 text-center text-sm text-ink-muted">Your uploaded files will appear here.</div>}
        </div>
      </section>
    </div>
  );
}
