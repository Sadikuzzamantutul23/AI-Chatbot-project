import { useEffect, useState } from "react";
import { Download, Image as ImageIcon, LoaderCircle } from "lucide-react";
import { downloadFile } from "../services/files";

export default function GeneratedMediaPreview({ file }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    downloadFile(file.id)
      .then((blob) => {
        const nextUrl = URL.createObjectURL(blob);
        if (active) {
          objectUrl = nextUrl;
          setUrl(nextUrl);
        } else {
          URL.revokeObjectURL(nextUrl);
        }
      })
      .catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file.id]);

  if (error) return <p className="mt-3 text-xs text-ink-muted">Generated file is unavailable.</p>;
  return (
    <div className="mt-3 w-fit max-w-full overflow-hidden rounded-xl border border-border bg-surface">
      {url && file.content_type.startsWith("image/") ? <img className="max-h-[420px] max-w-full object-contain" src={url} alt={file.filename} /> : !url ? <div className="flex items-center gap-2 px-3 py-4 text-xs text-ink-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Loading generated file</div> : null}
      <div className="flex items-center gap-2 border-t border-border px-3 py-2">
        <ImageIcon className="size-4 shrink-0 text-accent-strong" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-xs text-ink-secondary" title={file.filename}>{file.filename}</span>
        {url && <a className="grid size-7 place-items-center rounded-md text-ink-muted hover:bg-surface-hover hover:text-ink" href={url} download={file.filename} aria-label={`Download ${file.filename}`}><Download className="size-4" aria-hidden="true" /></a>}
      </div>
    </div>
  );
}
