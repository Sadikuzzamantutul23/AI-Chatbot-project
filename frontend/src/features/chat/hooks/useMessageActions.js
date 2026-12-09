import { api } from "../../../lib/api";
import apiError from "../../../utils/apiError";
import useMessageStreamActions from "./useMessageStreamActions";
import useMessageStandardActions from "./useMessageStandardActions";

export default function useMessageActions(options) {
  const {
    activeChatIdRef, abortControllerRef, loadConversations, setError, setMessages,
  } = options;

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const refreshMessages = async (chatId) => {
    if (!chatId) return;

    try {
      const { data } = await api.get(`/api/conversations/${chatId}/messages`);

      if (activeChatIdRef.current === chatId) {
        setMessages(data);
      }

      await loadConversations();
    } catch (e) {
      setError(apiError(e));
    }
  };

  const streamActions = useMessageStreamActions({ ...options, refreshMessages });
  const standardActions = useMessageStandardActions(options);

  return { stopGeneration, ...streamActions, ...standardActions };
}
