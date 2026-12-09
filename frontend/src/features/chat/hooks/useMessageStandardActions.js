import { api } from "../../../lib/api";
import apiError from "../../../utils/apiError";

export default function useMessageStandardActions({
  activeChatId,
  sending,
  setError,
  setSending,
  setMessages,
  activeChatIdRef,
  loadConversations,
}) {
  const handleDeleteMessage = async (messageId) => {
      if (!activeChatId || sending) return;

      const chatId = activeChatId;

      setError("");

      try {
        await api.delete(
          `/api/conversations/${chatId}/messages/${messageId}`
        );

        setMessages((items) =>
          activeChatIdRef.current === chatId
            ? items.filter((item) => item.id !== messageId)
            : items
        );

        await loadConversations();

      } catch (e) {
        setError(apiError(e));
      }
    };

  const regenerateResponse = async () => {
      if (!activeChatId || sending) return;

      setError("");
      setSending(true);

      try {
        const { data } = await api.post(
          `/api/conversations/${activeChatId}/messages/regenerate`
        );

        setMessages((items) =>
          items.map((item) =>
            item.id === data.id ? data : item
          )
        );

        await loadConversations();

      } catch (e) {
        setError(apiError(e));

      } finally {
        setSending(false);
      }
    };

  return { handleDeleteMessage, regenerateResponse };
}
