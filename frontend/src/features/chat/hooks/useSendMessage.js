import { api } from "../../../lib/api";
import apiError from "../../../utils/apiError";

export default function useSendMessage({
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
  refreshMessages,
  clearAttachments,
  aiSelection = "auto",
}) {
  const handleSend = async (text, attachments = []) => {
    const prompt = text.trim();

    if (!prompt || sending) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setError("");
    setSending(true);

    const optimisticId = `pending-${Date.now()}`;
    const assistantId = `streaming-${Date.now()}`;

    let chatId = activeChatId;

    try {
      // 1. Create conversation if none exists
      if (!chatId) {
        const { data } = await api.post("/api/conversations", {
          title: prompt.slice(0, 48) || "New Chat",
        });

        chatId = data.id;

        if (activeChatIdRef.current === null) {
          activeChatIdRef.current = chatId;
          skipNextMessageLoad.current = chatId;
          setActiveChatId(chatId);
        }

        setConversations((items) => [data, ...items]);
      }

      // 2. Show optimistic messages
      setMessages((items) =>
        activeChatIdRef.current === chatId
          ? [
              ...items,
              {
                id: optimisticId,
                role: "user",
                content: prompt,
                attachments,
              },
              {
                id: assistantId,
                role: "assistant",
                content: "",
              },
            ]
          : items
      );

      // 3. Get authentication token
      const authToken = localStorage.getItem("chat_token");

      // 4. Start streaming request
      const response = await fetch(
        `${api.defaults.baseURL}/api/conversations/${chatId}/messages/stream`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authToken
              ? { Authorization: `Bearer ${authToken}` }
              : {}),
          },
          body: JSON.stringify({
            content: prompt,
            attachment_ids: attachments.map((file) => file.id),
            provider: aiSelection === "auto" ? "auto" : aiSelection.split("::")[0],
            model: aiSelection === "auto" ? null : aiSelection.split("::").slice(1).join("::"),
          }),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        let detail = `Request failed: ${response.status}`;
        try {
          const payload = await response.json();
          detail = payload.detail || detail;
        } catch {
          // Keep the status-based message if the response isn't JSON.
        }
        throw new Error(detail);
      }

      if (!response.body) {
        throw new Error(
          "Streaming is not supported by this response."
        );
      }

      // 5. Read streaming response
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
                    item.id === optimisticId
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

      // 6. Refresh conversations after success
      await loadConversations();
      clearAttachments?.();

    } catch (e) {
      if (e.name === "AbortError") {
        setMessages((items) =>
          activeChatIdRef.current === chatId
            ? items.filter((item) => item.id !== assistantId)
            : items
        );

        await refreshMessages(chatId);

      } else {
        setError(e.message || apiError(e));

        setMessages((items) =>
          activeChatIdRef.current === chatId
            ? items.filter((item) => item.id !== assistantId)
            : items
        );

        // 7. Refresh messages to get actual database IDs
        if (chatId) {
          await refreshMessages(chatId);
        }
      }

    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      setSending(false);
    }
  };

  return handleSend;
}
