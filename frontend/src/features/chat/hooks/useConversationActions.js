import { useCallback } from "react";
import { api } from "../../../lib/api";
import apiError from "../../../utils/apiError";
import { exportChatAsTxt, exportChatAsPdf, exportChatAsMarkdown } from "../../../utils/exportChat";

export default function useConversationActions({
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
}) {
  const handleExportChat = () => {
  if (!activeChat || !messages.length) return;

  exportChatAsTxt(activeChat, messages);
};

// PDF Export
const handleExportPdf = () => {
  if (!activeChat || !messages.length) return;

  exportChatAsPdf(activeChat, messages);
};
// Markdown Export
const handleExportMarkdown = () => {
  if (!activeChat || !messages.length) return;

  exportChatAsMarkdown(activeChat, messages);
};
  // Search conversations
  const handleSearch = useCallback(async (query) => {
    const requestId = ++searchRequestIdRef.current;

    if (!query) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    setSearchLoading(true);

    try {
      const { data } = await api.get(
        "/api/conversations/search",
        {
          params: {
            q: query,
          },
        }
      );

      // Ignore outdated search responses.
      if (requestId !== searchRequestIdRef.current) {
        return;
      }

      setSearchResults(data);

    } catch (e) {
      if (requestId !== searchRequestIdRef.current) {
        return;
      }

      setSearchResults([]);
      setError(apiError(e));

    } finally {
      if (requestId === searchRequestIdRef.current) {
        setSearchLoading(false);
      }
    }
  }, [setError, setSearchLoading, searchRequestIdRef, setSearchResults]);

  // New chat
  const handleNewChat = () => {
    stopGeneration();

    activeChatIdRef.current = null;

    setActiveView("chat");
    setActiveChatId(null);
    setMessages([]);
    setLoading(false);
    setError("");
    setMobileOpen(false);
  };

  // Select conversation
  const selectChat = (id) => {
    stopGeneration();

    activeChatIdRef.current = id;

    setActiveView("chat");
    setMessages([]);
    setLoading(true);
    setError("");
    setActiveChatId(id);
    setMobileOpen(false);
  };

  // Rename conversation
  const renameChat = async (chat, title) => {
    if (!title?.trim() || title.trim() === chat.title) return;

    try {
      const { data } = await api.patch(
        `/api/conversations/${chat.id}`,
        {
          title: title.trim(),
        }
      );

      setConversations((items) =>
        items.map((item) =>
          item.id === chat.id ? data : item
        )
      );

      setSearchResults((items) =>
        items.map((item) =>
          item.id === chat.id ? data : item
        )
      );

    } catch (e) {
      setError(apiError(e));
    }
  };

  // Pin / Unpin conversation
  
// Pin / Unpin conversation
const togglePinChat = async (chat) => {
  if (!chat?.id) return;

  setError("");

  try {
    const { data } = await api.patch(
      `/api/conversations/${chat.id}/pin`
    );

    const sortConversations = (items) =>
      items
        .map((item) =>
          item.id === chat.id ? data : item
        )
        .sort((a, b) => {
          if (a.is_pinned !== b.is_pinned) {
            return a.is_pinned ? -1 : 1;
          }

          return (
            new Date(b.updated_at) -
            new Date(a.updated_at)
          );
        });

    setConversations(sortConversations);
    setSearchResults(sortConversations);
  } catch (e) {
    setError(apiError(e));
  }
};


  // Delete conversation
  const deleteChat = async (chat) => {
    try {
      await api.delete(`/api/conversations/${chat.id}`);

      setConversations((items) =>
        items.filter((item) => item.id !== chat.id)
      );

      setSearchResults((items) =>
        items.filter((item) => item.id !== chat.id)
      );

      if (activeChatId === chat.id) {
        handleNewChat();
      }

    } catch (e) {
      setError(apiError(e));
    }
  };

  // Logout
  const logout = () => {
    stopGeneration();

    searchRequestIdRef.current++;

    activeChatIdRef.current = null;

    localStorage.removeItem("chat_token");

    setAuthToken(null);
    setToken(null);
    setUser(null);
    setConversations([]);
    setSearchResults([]);
    setSearchLoading(false);
    setConversationsLoading(false);
    setActiveChatId(null);
    setMessages([]);
    setSending(false);
  };

  return {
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
  };
}
