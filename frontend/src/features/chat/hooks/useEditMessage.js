import { api } from "../../../lib/api";
import apiError from "../../../utils/apiError";

export default function useEditMessage({
  activeChatId,
  sending,
  setError,
  setSending,
  setMessages,
  activeChatIdRef,
  abortControllerRef,
  loadConversations,
  refreshMessages
}) {
  const handleEditMessage = async (messageId, editedText) => {
      if (!activeChatId || sending) return;

      const chatId = activeChatId;
      const assistantId = `editing-${Date.now()}`;

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setError("");
      setSending(true);

      setMessages((items) => {
        const messageIndex = items.findIndex(
          (item) => item.id === messageId
        );

        if (messageIndex === -1) return items;

        return [
          ...items.slice(0, messageIndex),
          {
            ...items[messageIndex],
            content: editedText,
          },
          {
            id: assistantId,
            role: "assistant",
            content: "",
          },
        ];
      });

      try {
        const authToken = localStorage.getItem("chat_token");

        const response = await fetch(
          `${api.defaults.baseURL}/api/conversations/${chatId}/messages/${messageId}/edit-stream`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(authToken
                ? { Authorization: `Bearer ${authToken}` }
                : {}),
            },
            body: JSON.stringify({
              content: editedText,
            }),
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          const result = await response.json().catch(() => ({}));

          throw new Error(
            result.detail || `Request failed: ${response.status}`
          );
        }

        if (!response.body) {
          throw new Error(
            "Streaming is not supported by this response."
          );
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
              setMessages((items) =>
                activeChatIdRef.current === chatId
                  ? items.map((item) =>
                      item.id === assistantId
                        ? payload.assistant_message
                        : item
                    )
                  : items
              );
            }

            if (payload.type === "error") {
              throw new Error(
                payload.detail || "AI response failed."
              );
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

  return handleEditMessage;
}
