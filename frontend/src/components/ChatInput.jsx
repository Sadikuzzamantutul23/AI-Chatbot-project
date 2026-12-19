
import { useEffect, useRef, useState } from "react";
import { ArrowUp, LoaderCircle, Paperclip, Plus, Square, X } from "lucide-react";
import formatFileSize from "../features/chat/utils/formatFileSize";

const acceptedTypes = ".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.gif,.webp";

function getFileType(file) {
  const extension = file.filename?.split(".").pop()?.toUpperCase();
  const mimeType = file.content_type?.split("/").pop()?.toUpperCase();
  return mimeType === "PLAIN" ? (extension || "TXT") : (mimeType || extension || "FILE");
}

export default function ChatInput({
  onSend,
  onStop,
  sending,
  disabled,
  attachments = [],
  onRemoveAttachment,
  onUploadFiles,
  maxAttachments = 10,
}) {
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  const submit = (event) => {
    event.preventDefault();

    if ((!message.trim() && !attachments.length) || disabled || uploading) return;

    onSend(message.trim() || "Please analyze the attached file(s).", attachments);
    setMessage("");
  };

  const handleFileSelection = async (event) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    if (!files.length || !onUploadFiles) return;

    setUploading(true);
    try {
      await onUploadFiles(files);
    } finally {
      setUploading(false);
    }
  };

  const keyDown = (event) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();
      submit(event);
    }
  };

  useEffect(() => {
    const textarea = textareaRef.current;

    if (!textarea) return;

    textarea.style.height = "auto";

    const maxHeight = 24 * 6;

    textarea.style.height = `${Math.min(
      textarea.scrollHeight,
      maxHeight
    )}px`;

    textarea.style.overflowY =
      textarea.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [message]);

  return (
    <footer className="z-[2] w-[min(calc(100%-3rem),50rem)] shrink-0 self-center bg-page pb-[13px] pt-2.5 max-md:w-[calc(100%-1.75rem)] max-md:pb-[max(10px,env(safe-area-inset-bottom))] max-md:pt-[7px]">
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2" aria-label="Files attached to this message">
          {attachments.map((file) => (
            <div className="flex max-w-full items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-left shadow-sm" key={file.id}>
              <Paperclip size={15} strokeWidth={1.75} className="shrink-0 text-accent-strong" aria-hidden="true" />
              <span className="min-w-0">
                <strong className="block max-w-44 truncate text-[11px] font-medium text-ink-secondary" title={file.filename}>{file.filename}</strong>
                <span className="block text-[10px] text-ink-muted">{getFileType(file)} · {formatFileSize(file.size_bytes)}</span>
              </span>
              <button type="button" className="grid size-6 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-surface-hover hover:text-ink" aria-label={`Remove ${file.filename}`} onClick={() => onRemoveAttachment(file.id)} disabled={sending}>
                <X size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <form
        onSubmit={submit}
        className="flex min-h-[58px] items-end gap-2.5 rounded-2xl border border-border bg-surface px-4 py-2.5 shadow-sm transition-all duration-150 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent/20"
      >
        <input
          ref={fileInputRef}
          className="hidden"
          type="file"
          accept={acceptedTypes}
          multiple
          onChange={handleFileSelection}
          aria-label="Choose files to attach"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || uploading || attachments.length >= maxAttachments}
          className="grid size-9 shrink-0 place-items-center rounded-[11px] text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink-secondary disabled:cursor-not-allowed disabled:opacity-45"
          aria-label={attachments.length >= maxAttachments ? "Maximum attachments reached" : "Add an attachment"}
          title={attachments.length >= maxAttachments ? `Up to ${maxAttachments} files per message` : "Attach a file"}
        >
          {uploading ? <LoaderCircle size={18} strokeWidth={1.75} className="animate-spin" aria-hidden="true" /> : <Plus size={19} strokeWidth={1.75} aria-hidden="true" />}
        </button>
        <textarea
          ref={textareaRef}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={keyDown}
          placeholder="Message Clarity…"
          rows={1}
          disabled={disabled}
          aria-label="Your message"
          className="min-h-6 max-h-36 flex-1 resize-none border-0 bg-transparent py-[3px] text-sm leading-6 text-ink outline-none placeholder:text-ink-muted focus:ring-0"
        />

        {sending ? (
          <button
            type="button"
            onClick={onStop}
            className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-danger text-white transition-colors hover:bg-danger/80"
            aria-label="Stop generating response"
            title="Stop generating"
          >
            <Square
              size={15}
              strokeWidth={2.5}
              fill="currentColor"
              aria-hidden="true"
            />
          </button>
        ) : (
          <button
            className={`grid size-9 shrink-0 place-items-center rounded-[11px] transition-colors duration-150 ${
              message.trim() || attachments.length
                ? "bg-accent-strong text-white hover:bg-accent"
                : "bg-border text-ink-subtle"
            }`}
            type="submit"
            disabled={disabled || uploading || (!message.trim() && !attachments.length)}
            aria-label="Send message"
          >
            <ArrowUp
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        )}
      </form>

      <div className="flex justify-between gap-2 px-1 pt-2 text-[10px] text-ink-muted max-md:justify-center max-md:text-[9px]">
        <span className="max-md:hidden">
          AI can make mistakes. Check important information.
        </span>

        <span>
          <kbd className="text-ink-muted">Enter</kbd> to send ·{" "}
          <kbd className="text-ink-muted">Shift</kbd> +{" "}
          <kbd className="text-ink-muted">Enter</kbd> for a new line
        </span>
      </div>
    </footer>
  );
}
