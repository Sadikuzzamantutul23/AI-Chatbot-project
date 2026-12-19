
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { api, setAuthToken ,getApiError,} from "./lib/api";
import useMessageActions from "./features/chat/hooks/useMessageActions";
import useConversationActions from "./features/chat/hooks/useConversationActions";
import Sidebar from "./components/Sidebar";
import Navbar from "./components/Navbar";
import WelcomeScreen from "./components/WelcomeScreen";
import ChatInput from "./components/ChatInput";
import AuthScreen from "./components/AuthScreen";
import AdminDashboard from "./features/admin/AdminDashboard";
import { toast } from "sonner";
import apiError from "./utils/apiError";
import { uploadFile } from "./features/chat/services/files";

const ChatMessages = lazy(() => import("./components/ChatMessages"));

function App() {
  const [token, setToken] = useState(() =>
    localStorage.getItem("chat_token")
  );

  const [user, setUser] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(
    () => Boolean(localStorage.getItem("chat_token"))
  );

  // Search states
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const [aiCatalog, setAiCatalog] = useState(null);
  const [aiSelection, setAiSelection] = useState(() => localStorage.getItem("clarity_ai_model") || "auto");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeView, setActiveView] = useState("chat");

  const [theme, setTheme] = useState(() =>
    localStorage.getItem("clarity_theme") === "dark"
      ? "dark"
      : "light"
  );

  const activeChatIdRef = useRef(activeChatId);
  const skipNextMessageLoad = useRef(null);
  const abortControllerRef = useRef(null);

  // Search request tracking
  const searchRequestIdRef = useRef(0);

  const activeChat = useMemo(
    () => conversations.find((chat) => chat.id === activeChatId),
    [conversations, activeChatId]
  );
  const effectiveAISelection = useMemo(() => {
    if (aiSelection === "auto" || !aiCatalog) return "auto";
    const [provider, model] = aiSelection.split("::");
    const available = aiCatalog.providers?.some((item) => item.id === provider && item.models?.some((entry) => entry.model === model && entry.available));
    return available ? aiSelection : "auto";
  }, [aiCatalog, aiSelection]);
  const selectedModel = useMemo(() => {
    if (effectiveAISelection === "auto") return null;
    const [provider, model] = effectiveAISelection.split("::");
    return aiCatalog.providers?.find((item) => item.id === provider)?.models?.find((item) => item.model === model) || null;
  }, [aiCatalog, effectiveAISelection]);
  const maxAttachments = selectedModel?.capabilities?.max_attachments || aiCatalog?.auto?.max_attachments || 10;
  const changeAISelection = (selection) => {
    setAiSelection(selection);
    localStorage.setItem("clarity_ai_model", selection);
  };

  const saveToken = (value) => {
    localStorage.setItem("chat_token", value);
    setAuthToken(value);
    setToken(value);
    setConversationsLoading(true);
  };

  // Theme
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("clarity_theme", theme);
  }, [theme]);

  // Load conversations
  const loadConversations = useCallback(async () => {
    const { data } = await api.get("/api/conversations");
    setConversations(data);
  }, []);

  const handleUploadFiles = async (selectedFiles) => {
    const room = Math.max(0, maxAttachments - pendingAttachments.length);
    const files = selectedFiles.slice(0, room);
    if (files.length < selectedFiles.length) {
      toast.error(`This model accepts up to ${maxAttachments} attachments per message.`);
    }
    if (!files.length) return;

    let uploadedCount = 0;
    for (const file of files) {
      try {
        const uploaded = await uploadFile(file);
        setPendingAttachments((current) => {
          const knownIds = new Set(current.map((item) => item.id));
          if (current.length >= maxAttachments || knownIds.has(uploaded.id)) return current;
          return [...current, uploaded];
        });
        uploadedCount += 1;
      } catch (error) {
        toast.error(apiError(error));
        break;
      }
    }
    if (uploadedCount) {
      toast.success(`${uploadedCount} file${uploadedCount === 1 ? "" : "s"} uploaded`);
    }
  };

  const attachExistingFile = (file) => {
    setPendingAttachments((current) => {
      if (current.some((item) => item.id === file.id)) return current;
      if (current.length >= maxAttachments) {
        toast.error(`This model accepts up to ${maxAttachments} attachments per message.`);
        return current;
      }
      return [...current, file];
    });
  };

  const handleFileDeleted = (fileId) => {
    setPendingAttachments((current) => current.filter((file) => file.id !== fileId));
    setMessages((current) => current.map((message) => ({
      ...message,
      attachments: message.attachments?.filter((file) => file.id !== fileId) ?? [],
    })));
  };

  const {
    stopGeneration,
    handleSend,
    handleEditMessage,
    handleDeleteMessage,
    regenerateResponse,
    retryMessage,
  } = useMessageActions({
    activeChatId,
    sending,
    setError,
    setSending,
    setMessages,
    activeChatIdRef,
    abortControllerRef,
    skipNextMessageLoad,
    setActiveChatId,
    setConversations,
    loadConversations,
    clearAttachments: () => setPendingAttachments([]),
    aiSelection: effectiveAISelection,
  });

  const {
    handleExportChat,
    handleExportPdf,
    handleExportMarkdown,
    handleSearch,
    handleNewChat,
    selectChat,
    renameChat,
    togglePinChat,
    deleteChat,
    logout,
  } = useConversationActions({
    activeChat,
    messages,
    activeChatId,
    activeChatIdRef,
    setActiveView,
    setActiveChatId,
    setMessages,
    setLoading,
    setError,
    setMobileOpen,
    stopGeneration,
    setConversations,
    setSearchResults,
    setSearchLoading,
    searchRequestIdRef,
    setAuthToken,
    setToken,
    setUser,
    setConversationsLoading,
    setSending,
  });

  // Authentication
  useEffect(() => {
    setAuthToken(token);

    if (!token) return;

    let mounted = true;

    api.get("/api/ai/models").then(({ data }) => {
      if (mounted) setAiCatalog(data);
    }).catch(() => {
      if (mounted) setAiCatalog({ providers: [], auto: { max_attachments: 10 } });
    });

    Promise.all([
      api.get("/api/auth/me"),
      api.get("/api/conversations"),
    ])
      .then(([profile, chats]) => {
        if (!mounted) return;

        setUser(profile.data);
        setConversations(chats.data);
      })
      .catch(() => {
        if (!mounted) return;

        localStorage.removeItem("chat_token");
        setAuthToken(null);
        setToken(null);
      })
      .finally(() => {
        if (mounted) setConversationsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [token]);

  // Authentication expired
  useEffect(() => {
    const handleExpired = () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;

      searchRequestIdRef.current++;

      activeChatIdRef.current = null;

      setSending(false);
      setToken(null);
      setUser(null);
      setConversations([]);
      setSearchResults([]);
      setSearchLoading(false);
      setMessages([]);
      setActiveChatId(null);
    };

    window.addEventListener("chat:auth-expired", handleExpired);

    return () => {
      window.removeEventListener("chat:auth-expired", handleExpired);
    };
  }, []);

  // Load active conversation messages
  useEffect(() => {
    if (!activeChatId || !token) return;

    if (skipNextMessageLoad.current === activeChatId) {
      skipNextMessageLoad.current = null;
      return;
    }

    let mounted = true;

    api
      .get(`/api/conversations/${activeChatId}/messages`)
      .then(({ data }) => {
        if (mounted) setMessages(data);
      })
      .catch((e) => {
        if (mounted) setError(getApiError(e));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [activeChatId, token]);

  if (!token || !user) {
    return (
      <AuthScreen
        onAuthenticated={(result) => {
          saveToken(result.token);
          setUser(result.user);
        }}
      />
    );
  }

  return (
    <div className="flex h-dvh min-h-0 w-full overflow-hidden bg-page text-ink">
      <Sidebar
        onNewChat={() => { handleNewChat(); setPendingAttachments([]); }}
        conversations={conversations}
        conversationsLoading={conversationsLoading}
        activeChatId={activeChatId}
        onSelectChat={(id) => { setPendingAttachments([]); selectChat(id); }}
        user={user}
        isAdmin={user.is_admin}
        onOpenAdmin={() => {
          stopGeneration();
          setActiveView("admin");
          setMobileOpen(false);
        }}
        onThemeToggle={() =>
          setTheme((current) =>
            current === "light" ? "dark" : "light"
          )
        }
        theme={theme}
        onLogout={() => { logout(); setPendingAttachments([]); }}
        onRename={renameChat}
        onDelete={deleteChat}
        onPin={togglePinChat}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onUploadFiles={handleUploadFiles}
        onAttachFile={attachExistingFile}
        onFileDeleted={handleFileDeleted}

        // Search props
        onSearch={handleSearch}
        searchResults={searchResults}
        searchLoading={searchLoading}
      />

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-page">
        {activeView === "admin" && user.is_admin ? (
          <AdminDashboard
            user={user}
            onBack={() => setActiveView("chat")}
          />
        ) : (
          <>
            
<Navbar
  title={activeChat?.title}
  onMenu={() => setMobileOpen(true)}
  modelCatalog={aiCatalog}
  aiSelection={effectiveAISelection}
  onAISelectionChange={changeAISelection}
/>

{messages.length > 0 && (
  

<div className="flex justify-end gap-2 px-6 pt-3 max-md:px-4">
  <button
    type="button"
    onClick={handleExportChat}
    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover"
  >
    Export TXT
  </button>

  <button
    type="button"
    onClick={handleExportPdf}
    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover"
  >
    Export PDF
  </button>

  <button
    type="button"
    onClick={handleExportMarkdown}
    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-ink-secondary transition hover:bg-surface-hover"
  >
    Export MD
  </button>
</div>


)}

<div className="flex min-h-0 flex-1 flex-col overflow-hidden">

              {error && (
                <div
                  className="mx-auto mt-3 flex w-[min(calc(100%-3rem),48rem)] items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger max-md:w-[calc(100%-1.75rem)]"
                  role="alert"
                >
                  <span>{error}</span>

                  <button
                    className="font-semibold"
                    onClick={() => setError("")}
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {loading ? (
                <div className="flex min-h-0 flex-1 items-center justify-center gap-3 text-sm text-ink-muted">
                  <span className="size-[18px] animate-spin rounded-full border-2 border-border-strong border-t-accent" />
                  Loading conversation…
                </div>
              ) : messages.length === 0 ? (
                <WelcomeScreen onSuggestionClick={handleSend} />
              ) : (
                <Suspense
                  fallback={
                    <div className="flex min-h-0 flex-1 items-center justify-center gap-3 text-sm text-ink-muted">
                      <span className="size-[18px] animate-spin rounded-full border-2 border-border-strong border-t-accent" />
                      Preparing conversation…
                    </div>
                  }
                >
                  <ChatMessages
                    messages={messages}
                    sending={sending}
                    onRegenerate={regenerateResponse}
                    onRetry={retryMessage}
                    onEdit={handleEditMessage}
                    onDelete={handleDeleteMessage}
                  />
                </Suspense>
              )}
            </div>

            <ChatInput
              onSend={handleSend}
              onStop={stopGeneration}
              sending={sending}
              disabled={sending}
              attachments={pendingAttachments}
              onUploadFiles={handleUploadFiles}
              maxAttachments={maxAttachments}
              onRemoveAttachment={(fileId) => setPendingAttachments((current) => current.filter((file) => file.id !== fileId))}
            />
          </>
        )}
      </main>
    </div>
  );
}



export default App;
