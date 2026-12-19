import { useEffect, useRef, useState } from "react";
import { Files, LoaderCircle, MessageSquarePlus, Plus, Upload } from "lucide-react";

const iconProps = { size: 18, strokeWidth: 1.75, "aria-hidden": true };
const fileTypes = ".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.gif,.webp";

export default function AttachmentMenu({ onNewChat, onUploadFiles, onManageFiles }) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const selectFiles = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    setOpen(false);
    if (!selected.length) return;
    setUploading(true);
    try {
      await onUploadFiles(selected);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="relative shrink-0" ref={rootRef}>
      <button
        type="button"
        className="flex h-[43px] w-full items-center gap-2.5 rounded-xl border border-border bg-surface px-3 text-left text-[13px] font-semibold text-ink-secondary shadow-sm transition-colors hover:border-border-strong hover:bg-surface-hover"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Create a chat or add files"
        aria-busy={uploading}
        disabled={uploading}
      >
        <Plus {...iconProps} className="text-accent" />
        <span className="flex-1">{uploading ? "Uploading files…" : "New conversation"}</span>
        {uploading ? <LoaderCircle {...iconProps} className="animate-spin text-accent" /> : <kbd className="text-[11px] font-normal text-ink-subtle">⌘ K</kbd>}
      </button>
      <input
        ref={inputRef}
        className="hidden"
        type="file"
        accept={fileTypes}
        multiple
        onChange={selectFiles}
        aria-label="Choose files to upload"
      />
      {open && (
        <div className="absolute left-0 right-0 top-[49px] z-40 grid gap-0.5 rounded-xl border border-border bg-surface p-1.5 shadow-xl" role="menu" aria-label="Create and attach">
          <button role="menuitem" onClick={() => { setOpen(false); onNewChat(); }} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover">
            <MessageSquarePlus {...iconProps} />New chat
          </button>
          <button role="menuitem" onClick={() => inputRef.current?.click()} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover">
            <Upload {...iconProps} />Upload files or images
          </button>
          <button role="menuitem" onClick={() => { setOpen(false); onManageFiles(); }} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover">
            <Files {...iconProps} />Your files
          </button>
        </div>
      )}
    </div>
  );
}
