import { api } from "../../../lib/api";
import apiError from "../../../utils/apiError";

export default function useMessageActions({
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
}) {
  // Stop current AI generation
  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  // Refresh messages after stopping
  const refreshMessages = async (chatId) => {
    if (!chatId) return;

    try {
      const { data } = await api.get(
        `/api/conversations/${chatId}/messages`
      );

      if (activeChatIdRef.current === chatId) {
        setMessages(data);
      }

      await loadConversations();
    } catch (e) {
      setError(apiError(e));
    }
  };

  // Send a new message

const handleSend = async (text) => {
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
        }),
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      throw new Error(`Request failed: ${response.status}`);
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


  // Edit an existing user message and regenerate AI response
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

  // Delete an individual message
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

  // Regenerate the last AI response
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

  // Retry a failed AI response for an existing user message
  const retryMessage = async (messageId) => {
    if (!activeChatId || sending) return;

    const chatId = activeChatId;
    const assistantId = `retrying-${Date.now()}`;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setError("");
    setSending(true);

    // Add a temporary assistant message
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


  return {
    stopGeneration,
    handleSend,
    handleEditMessage,
    handleDeleteMessage,
    regenerateResponse,
    retryMessage,
  };
}
