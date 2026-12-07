import { Ellipsis, MessageSquare, Pencil, Pin, Trash2 } from "lucide-react";

const iconProps = { size: 18, strokeWidth: 1.75, "aria-hidden": true };
const iconClass = "size-[18px] shrink-0 stroke-[1.75]";

export default function ConversationItem({ chat, active, onSelectChat, onRename, onDelete, onPin, menuId, setMenuId, renamingId, setRenamingId, renamingTitle, setRenamingTitle, deletingId, setDeletingId, beginRename }) {
  return (
    <div className={`group relative my-0.5 flex min-w-0 items-center rounded-lg transition-colors ${active ? "bg-accent-soft" : "hover:bg-surface-hover"}`}>
      {renamingId === chat.id ? (
        <form className="grid w-full gap-1.5 p-1.5" onSubmit={(event) => { event.preventDefault(); onRename(chat, renamingTitle); setRenamingId(null); }}>
          <input aria-label="Conversation title" autoFocus maxLength={255} value={renamingTitle} onChange={(event) => setRenamingTitle(event.target.value)} className="h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-xs text-ink" />
          <div className="flex gap-1.5"><button type="submit" disabled={!renamingTitle.trim()} className="rounded-md bg-accent-strong px-2 py-1 text-xs text-page disabled:opacity-50">Save</button><button type="button" onClick={() => setRenamingId(null)} className="rounded-md border border-border px-2 py-1 text-xs text-ink-secondary">Cancel</button></div>
        </form>
      ) : (
        <>
          <button className="flex h-[38px] min-w-0 flex-1 items-center gap-2 rounded-lg bg-transparent px-2 text-left text-xs text-ink-secondary" title={chat.title} onClick={() => onSelectChat(chat.id)}>
            <MessageSquare {...iconProps} className={`${iconClass} size-4 text-ink-subtle`} />
            <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{chat.title}</span>
            {chat.is_pinned && <Pin size={13} className="shrink-0 text-accent" />}
          </button>
          <button className={`mr-1 grid size-[30px] shrink-0 place-items-center rounded-lg border-0 bg-transparent text-ink-subtle opacity-0 transition-opacity hover:bg-surface focus:opacity-100 focus-visible:opacity-100 ${menuId === chat.id ? "opacity-100" : "group-hover:opacity-100"}`} aria-label={`Actions for ${chat.title}`} aria-expanded={menuId === chat.id} onClick={() => setMenuId(menuId === chat.id ? null : chat.id)}><Ellipsis {...iconProps} /></button>
          {menuId === chat.id && <div className="absolute right-1 top-[34px] z-30 w-44 rounded-xl border border-border bg-surface p-1 shadow-xl" role="menu">
            <button role="menuitem" onClick={() => beginRename(chat)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover"><Pencil {...iconProps} />Rename</button>
            <button role="menuitem" onClick={() => { setMenuId(null); onPin?.(chat); }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover"><Pin {...iconProps} />{chat.is_pinned ? "Unpin conversation" : "Pin conversation"}</button>
            <button role="menuitem" className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-danger hover:bg-danger-soft" onClick={() => { setMenuId(null); setDeletingId(chat.id); }}><Trash2 {...iconProps} />Delete</button>
          </div>}
          {deletingId === chat.id && <div className="absolute left-1 right-1 top-full z-30 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface p-2 shadow-xl" role="group" aria-label="Confirm conversation deletion">
            <span className="w-full text-[11px] text-ink-secondary">Delete this conversation?</span>
            <button className="rounded-md border border-border px-2 py-1 text-[11px] text-danger" onClick={() => { setDeletingId(null); onDelete(chat); }}>Delete</button>
            <button className="rounded-md border border-border px-2 py-1 text-[11px] text-ink-secondary" onClick={() => setDeletingId(null)}>Cancel</button>
          </div>}
        </>
      )}
    </div>
  );
}
