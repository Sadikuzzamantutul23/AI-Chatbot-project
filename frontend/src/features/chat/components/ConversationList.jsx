import ConversationItem from "./ConversationItem";

export default function ConversationList({ groups, isSearching, searchLoading, conversationsLoading, activeChatId, onSelectChat, onRename, onDelete, onPin, menuId, setMenuId, renamingId, setRenamingId, renamingTitle, setRenamingTitle, deletingId, setDeletingId, beginRename }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-color:var(--border-strong)_transparent] [scrollbar-width:thin]" aria-live="polite">
      {isSearching && searchLoading ? (
        <p className="px-2 py-3 text-xs text-ink-muted">Searching conversations...</p>
      ) : conversationsLoading && !isSearching ? (
        <div className="grid gap-2 px-2 py-1" aria-label="Loading conversations">
          {Array.from({ length: 5 }, (_, index) => <div className="flex h-[34px] items-center gap-2.5 px-1" key={index}><i className="size-[15px] animate-pulse rounded-md bg-surface-hover" /><span className="h-[11px] w-[72%] animate-pulse rounded-lg bg-surface-hover" /></div>)}
        </div>
      ) : groups.length ? groups.map((group) => (
        <section className="mt-4 first:mt-0" key={group.label} aria-label={group.label}>
          <h2 className="mb-1 px-2 text-[10px] font-semibold text-ink-subtle">{group.label}</h2>
          {group.chats.map((chat) => <ConversationItem
            key={chat.id}
            chat={chat}
            active={activeChatId === chat.id}
            onSelectChat={onSelectChat}
            onRename={onRename}
            onDelete={onDelete}
            onPin={onPin}
            menuId={menuId}
            setMenuId={setMenuId}
            renamingId={renamingId}
            setRenamingId={setRenamingId}
            renamingTitle={renamingTitle}
            setRenamingTitle={setRenamingTitle}
            deletingId={deletingId}
            setDeletingId={setDeletingId}
            beginRename={beginRename}
          />)}
        </section>
      )) : (
        <p className="px-2 text-xs text-ink-muted">{isSearching ? "No matching conversations found." : "Your conversations will appear here."}</p>
      )}
    </div>
  );
}
