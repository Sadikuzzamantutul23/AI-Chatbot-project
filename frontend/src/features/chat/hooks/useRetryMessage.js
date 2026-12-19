
import { api } from "../../../lib/api";
import apiError from "../../../utils/apiError";

export default function useRetryMessage({
  activeChatId,
  sending,
  setError,
  setSending,
  setMessages,
  activeChatIdRef,
  abortControllerRef,
  loadConversations,
  refreshMessages,
}) {
  const retryMessage = async (messageId) => {
    if (!activeChatId || sending) return;

    const chatId = activeChatId;
    const assistantId = `retrying-${Date.now()}`;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setError("");
    setSending(true);

    // Add a temporary assistant message for streaming.
    setMessages((items) =>
      activeChatIdRef.current === chatId
        ? [
            ...items,
            {
              id: assistantId,
              role: "assistant",
              content: "",
            },
          ]
        : items
    );

    try {
      const authToken = localStorage.getItem("chat_token");

      const response = await fetch(
        `${api.defaults.baseURL}/api/conversations/${chatId}/messages/${messageId}/retry`,
        {
          method: "POST",
          headers: {
            ...(authToken
              ? { Authorization: `Bearer ${authToken}` }
              : {}),
          },
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));

        throw new Error(
          result.detail || `Retry failed: ${response.status}`
        );
      }

      if (!response.body) {
        throw new Error("Streaming is not supported by this response.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const event of events) {
          const line = event
            .split("\n")
            .find((item) => item.startsWith("data: "));

          if (!line) continue;

          const payload = JSON.parse(line.slice(6));

          if (payload.type === "user_message") {
            setMessages((items) =>
              activeChatIdRef.current === chatId
                ? items.map((item) =>
                    item.id === messageId
                      ? payload.message
                      : item
                  )
                : items
            );
          }

          if (payload.type === "chunk") {
            setMessages((items) =>
              activeChatIdRef.current === chatId
                ? items.map((item) =>
                    item.id === assistantId
                      ? {
                          ...item,
                          content: item.content + payload.text,
                        }
                      : item
                  )
                : items
            );
          }

          if (payload.type === "done") {
            const updatedAssistant = payload.assistant_message;

            setMessages((items) => {
              if (activeChatIdRef.current !== chatId) {
                return items;
              }

              // Remove temporary message and update existing assistant.
              const withoutTemporary = items.filter(
                (item) => item.id !== assistantId
              );

              const existingIndex = withoutTemporary.findIndex(
                (item) => item.id === updatedAssistant.id
              );

              if (existingIndex !== -1) {
                return withoutTemporary.map((item) =>
                  item.id === updatedAssistant.id
                    ? updatedAssistant
                    : item
                );
              }

              // No previous assistant response: add the new one.
              return [...withoutTemporary, updatedAssistant];
            });
          }

          if (payload.type === "error") {
            throw new Error(payload.detail || "Retry failed.");
          }
        }
      }

      await loadConversations();

    } catch (e) {
      if (e.name === "AbortError") {
        await refreshMessages(chatId);
      } else {
        setError(e.message || apiError(e));

        setMessages((items) =>
          activeChatIdRef.current === chatId
            ? items.filter((item) => item.id !== assistantId)
            : items
        );
      }

    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      setSending(false);
    }
  };

  return retryMessage;
}
