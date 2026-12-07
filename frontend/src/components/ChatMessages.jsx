
import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import MessageList from "../features/chat/components/MessageList";
import iconProps from "../features/chat/components/messageIcons";

export default function ChatMessages({
  messages = [],
  sending,
  onRegenerate,
  onRetry,
  onEdit,
  onDelete,
}) {
  const bottom = useRef(null);

  const [copiedId, setCopiedId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");

  useEffect(() => {
  bottom.current?.scrollIntoView({
    behavior: sending ? "auto" : "smooth",
    block: "end",
  });
}, [messages, sending]);

  const copy = async (message) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      toast.success("Message copied");
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error("Could not copy this message");
    }
  };

  // Start editing a user message
  const startEditing = (message) => {
    setEditingId(message.id);
    setEditText(message.content);
  };

  // Save edited message
  const saveEdit = () => {
    if (!editText.trim() || !editingId || sending) return;

    onEdit(editingId, editText.trim());

    setEditingId(null);
    setEditText("");
  };

  // Cancel editing
  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
  };
  // Delete a user message
  const handleDelete = (messageId) => {
  if (sending) return;

  const confirmed = window.confirm(
    "Are you sure you want to delete this message?"
  );

  if (confirmed) {
    onDelete?.(messageId);
  }
};

  const icon = "size-[18px] shrink-0 stroke-[1.75]";

  return (
   <div className="min-h-0 flex-1 overflow-y-auto"> 
      <div className="mx-auto w-full max-w-3xl px-6 pb-8 pt-7 max-md:px-4 max-md:pt-5">
        <MessageList
          messages={messages}
          sending={sending}
          onRegenerate={onRegenerate}
          onRetry={onRetry}
          copiedId={copiedId}
          copy={copy}
          editingId={editingId}
          editText={editText}
          setEditText={setEditText}
          saveEdit={saveEdit}
          cancelEdit={cancelEdit}
          startEditing={startEditing}
          handleDelete={handleDelete}
        />

        {sending && (
          <article className="mb-7 flex items-start gap-3 max-md:gap-2">
            <div className="mt-6 grid size-7 shrink-0 place-items-center rounded-[9px] bg-accent-soft text-accent-strong">
              <Sparkles {...iconProps(icon)} />
            </div>

            <div>
              <div className="mb-1 text-[11px] font-semibold text-ink-muted">
                Clarity
              </div>

              <div className="flex h-8 items-center gap-1">
                <i className="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:0ms]" />
                <i className="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:150ms]" />
                <i className="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:300ms]" />
              </div>
            </div>
          </article>
        )}

        <div ref={bottom} />
      </div>
    </div>
  );
}


