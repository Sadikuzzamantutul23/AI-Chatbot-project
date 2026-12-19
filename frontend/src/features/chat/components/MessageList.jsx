import { Check, Copy, Paperclip, RotateCcw, Sparkles, Pencil, X, Trash2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import CodeBlock from "./CodeBlock";
import iconProps from "./messageIcons";
import GeneratedMediaPreview from "./GeneratedMediaPreview";

export default function MessageList({ messages, sending, onRegenerate, onRetry, copiedId, copy, editingId, editText, setEditText, saveEdit, cancelEdit, startEditing, handleDelete }) {
  const icon = "size-[18px] shrink-0 stroke-[1.75]";
  return (
    <>
        {messages.map((message, index) => (
          <article
            className={`mb-7 flex items-start gap-3 max-md:mb-6 max-md:gap-2 ${
              message.role === "user" ? "justify-end" : ""
            }`}
            key={message.id}
          >
            {message.role === "assistant" && (
              <div
                className="mt-6 grid size-7 shrink-0 place-items-center rounded-[9px] bg-accent-soft text-accent-strong"
                aria-label="Clarity"
              >
                <Sparkles {...iconProps(icon)} />
              </div>
            )}

            <div
              className={`flex min-w-0 max-w-[min(100%,690px)] flex-1 flex-col items-start ${
                message.role === "user"
                  ? "max-w-[min(88%,620px)] flex-none items-end max-md:max-w-[92%]"
                  : ""
              }`}
            >
              <div className="mb-1 text-[11px] font-semibold text-ink-muted">
                {message.role === "assistant" ? "Clarity" : "You"}
              </div>

              {message.role === "user" && editingId === message.id ? (
                <div className="w-full rounded-xl border border-border bg-surface-soft p-3">
                  <textarea
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    rows={Math.min(
                      8,
                      Math.max(3, editText.split("\n").length)
                    )}
                    className="w-full resize-y bg-transparent text-sm leading-relaxed text-ink outline-none"
                    autoFocus
                    disabled={sending}
                  />

                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      onClick={cancelEdit}
                      disabled={sending}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-ink-muted hover:bg-surface-hover disabled:opacity-50"
                    >
                      <X size={14} />
                      Cancel
                    </button>

                     

                    <button
                      onClick={saveEdit}
                      disabled={!editText.trim() || sending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                    >
                      <Check size={14} />
                      Save & Regenerate
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={
                    message.role === "user"
                      ? "max-w-full whitespace-pre-wrap rounded-[15px_15px_4px_15px] border border-border bg-surface-soft px-3.5 py-2.5 text-sm leading-relaxed text-ink"
                      : "w-full break-words text-sm leading-[1.75] text-ink-secondary [&_p]:mb-3 [&_p:last-child]:mb-0 [&_h1]:mb-2 [&_h1]:mt-5 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:font-semibold [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_blockquote]:my-3 [&_blockquote]:border-l-[3px] [&_blockquote]:border-border-strong [&_blockquote]:pl-3 [&_blockquote]:text-ink-muted [&_a]:text-accent-strong [&_a]:underline [&_a]:underline-offset-2 [&_code:not(pre_code)]:rounded [&_code:not(pre_code)]:bg-surface-hover [&_code:not(pre_code)]:px-1 [&_code:not(pre_code)]:py-0.5 [&_code:not(pre_code)]:font-mono [&_pre]:my-3 [&_pre]:overflow-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-[var(--code-border)] [&_pre]:bg-[var(--code-bg)] [&_pre]:px-4 [&_pre]:pb-4 [&_pre]:pt-11 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:leading-relaxed [&_pre]:text-[var(--code-text)] [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:bg-surface-soft [&_th]:px-2.5 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-border [&_td]:px-2.5 [&_td]:py-2 [&_.hljs-comment]:text-slate-400 [&_.hljs-string]:text-amber-200 [&_.hljs-keyword]:text-rose-300 [&_.hljs-function]:text-sky-300 [&_.hljs-title]:text-sky-300 [&_.hljs-number]:text-orange-300 [&_.hljs-built_in]:text-cyan-300"
                  }
                >
                  {message.role === "assistant" ? (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[rehypeHighlight]}
                      components={{ pre: CodeBlock }}
                    >
                      {message.content}
                    </ReactMarkdown>
                  ) : (
                    message.content
                  )}
                </div>
              )}

              {message.role === "user" && message.attachments?.length > 0 && editingId !== message.id && (
                <ul className="mt-2 flex max-w-full flex-wrap justify-end gap-1.5 p-0" aria-label="Attached files">
                  {message.attachments.map((file) => (
                    <li key={file.id} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 text-[10px] text-ink-secondary">
                      <Paperclip size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span className="max-w-48 truncate" title={file.filename}>{file.filename}</span>
                    </li>
                  ))}
                </ul>
              )}

              {message.role === "assistant" && message.attachments?.filter((file) => file.is_generated).map((file) => (
                <GeneratedMediaPreview file={file} key={file.id} />
              ))}

              {message.role === "assistant" && (
                <div className="mt-2 flex gap-4">
                  <button
                    className="inline-flex items-center gap-1.5 py-1 text-[11px] text-ink-muted hover:text-accent-strong disabled:opacity-50"
                    aria-label="Copy assistant response"
                    onClick={() => copy(message)}
                  >
                    {copiedId === message.id ? (
                      <Check {...iconProps(icon)} />
                    ) : (
                      <Copy {...iconProps(icon)} />
                    )}
                    {copiedId === message.id ? "Copied" : "Copy"}
                  </button>

                  {index === messages.length - 1 && (
                    <button
                      className="inline-flex items-center gap-1.5 py-1 text-[11px] text-ink-muted hover:text-accent-strong disabled:opacity-50"
                      aria-label="Regenerate assistant response"
                      disabled={sending}
                      onClick={onRegenerate}
                    >
                      <RotateCcw {...iconProps(icon)} />
                      Regenerate
                    </button>
                  )}
                </div>
              )}

              {message.role === "user" && editingId !== message.id && (
                <div className="mt-2 flex justify-end gap-4">
                  <button
                    className="inline-flex items-center gap-1.5 py-1 text-[11px] text-ink-muted hover:text-accent-strong"
                    aria-label="Copy your message"
                    onClick={() => copy(message)}
                  >
                    {copiedId === message.id ? (
                      <Check {...iconProps(icon)} />
                    ) : (
                      <Copy {...iconProps(icon)} />
                    )}
                    {copiedId === message.id ? "Copied" : "Copy"}
                  </button>

                  <button
                    className="inline-flex items-center gap-1.5 py-1 text-[11px] text-ink-muted hover:text-accent-strong disabled:opacity-50"
                    aria-label="Edit your message"
                    disabled={sending}
                    onClick={() => startEditing(message)}
                  >
                    <Pencil {...iconProps(icon)} />
                    Edit
                  </button>

                  <button
                    className="inline-flex items-center gap-1.5 py-1 text-[11px] text-ink-muted hover:text-accent-strong disabled:opacity-50"
                    aria-label="Delete your message"
                    disabled={sending}
                    onClick={() => handleDelete(message.id)}
                  >
                    <Trash2 {...iconProps(icon)} />
                    Delete
                  </button>
                  {index === messages.length - 1 && (
  <button
    className="inline-flex items-center gap-1.5 py-1 text-[11px] text-ink-muted hover:text-accent-strong disabled:opacity-50"
    aria-label="Retry AI response"
    disabled={sending}
    onClick={() => onRetry?.(message.id)}
  >
    <RotateCcw {...iconProps(icon)} />
    Retry
  </button>
)}
                </div>
              )}
            </div>
          </article>
        ))}

    </>
  );
}
