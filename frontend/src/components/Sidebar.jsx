
import { useEffect, useMemo, useState } from "react";
import AccountMenu from "../features/chat/components/AccountMenu";
import AttachmentMenu from "../features/chat/components/AttachmentMenu";
import ConversationList from "../features/chat/components/ConversationList";
import FileManager from "../features/chat/components/FileManager";
import groupConversations from "../features/chat/utils/groupConversations";
import {
  Search,
  X,
} from "lucide-react";

const iconProps = {
  size: 18,
  strokeWidth: 1.75,
  "aria-hidden": true,
};


export default function Sidebar({
  onNewChat,
  conversations,
  conversationsLoading,
  activeChatId,
  onSelectChat,
  user,
  isAdmin,
  onOpenAdmin,
  onThemeToggle,
  theme,
  onLogout,
  onRename,
  onDelete,
  mobileOpen,
  onClose,
  onPin,

  // Search props
  onSearch,
  searchResults = [],
  searchLoading = false,
  onUploadFiles,
  onAttachFile,
  onFileDeleted,
}) {
  const [menuId, setMenuId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renamingTitle, setRenamingTitle] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [fileManagerOpen, setFileManagerOpen] = useState(false);

  // Debounced search
  useEffect(() => {
    const query = searchQuery.trim();

    const timer = setTimeout(() => {
      onSearch?.(query);
    }, 400);

    return () => clearTimeout(timer);
  }, [searchQuery, onSearch]);

  // Display search results when searching
  const isSearching = Boolean(searchQuery.trim());

  const displayedConversations = isSearching
    ? searchResults
    : conversations;

  const groups = useMemo(
    () => groupConversations(displayedConversations),
    [displayedConversations]
  );

  const beginRename = (chat) => {
    setMenuId(null);
    setRenamingId(chat.id);
    setRenamingTitle(chat.title);
  };

  return (
    <>
      {mobileOpen && (
        <button
          className="fixed inset-0 z-10 border-0 bg-scrim md:hidden"
          aria-label="Close navigation"
          onClick={onClose}
        />
      )}

      <aside
        className={`relative z-20 flex h-dvh min-h-0 w-[276px] shrink-0 flex-col border-r border-border bg-sidebar px-[14px] pb-3 pt-[21px] max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:w-[min(300px,calc(100vw-54px))] max-md:shadow-xl max-md:transition-transform max-md:duration-200 ${
          mobileOpen
            ? "max-md:translate-x-0"
            : "max-md:-translate-x-[103%]"
        }`}
        aria-label="Chat history"
      >
        {/* Header */}
        <div className="mb-[21px] flex h-[38px] items-center justify-between px-[7px]">
          <div className="flex items-center gap-[9px] text-[18px] font-bold tracking-tight text-ink">
            <span className="grid size-[29px] place-items-center rounded-[9px] bg-accent-strong text-base text-page">
              ✦
            </span>
            <span>Clarity</span>
          </div>

          <button
            className="hidden size-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-hover max-md:flex"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <X {...iconProps} />
          </button>
        </div>

        <AttachmentMenu
          onNewChat={onNewChat}
          onUploadFiles={onUploadFiles}
          onManageFiles={() => setFileManagerOpen(true)}
        />

        {/* Chat heading */}
        <div className="mb-2.5 mt-6 flex justify-between px-[9px] text-[10px] font-bold tracking-[.1em] text-ink-muted">
          <span>YOUR CHATS</span>
          <span>{isSearching ? searchResults.length : conversations.length}</span>
        </div>

        {/* Search input */}
        <div className="relative mb-3">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />

          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className="h-10 w-full rounded-xl border border-border bg-surface py-2 pl-9 pr-9 text-xs text-ink outline-none transition-colors placeholder:text-ink-muted focus:border-border-strong"
          />

          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-ink-muted hover:bg-surface-hover"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <ConversationList
          groups={groups}
          isSearching={isSearching}
          searchLoading={searchLoading}
          conversationsLoading={conversationsLoading}
          activeChatId={activeChatId}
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
        />

        <AccountMenu
          user={user}
          isAdmin={isAdmin}
          onOpenAdmin={onOpenAdmin}
          onManageFiles={() => setFileManagerOpen(true)}
          onThemeToggle={onThemeToggle}
          theme={theme}
          onLogout={onLogout}
        />
      </aside>
      <FileManager
        open={fileManagerOpen}
        onClose={() => setFileManagerOpen(false)}
        onAttach={onAttachFile}
        onFileDeleted={onFileDeleted}
      />
    </>
  );
}
