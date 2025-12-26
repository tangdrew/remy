import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import { useState, useCallback, useMemo } from "react";
import { ChatInput } from "./ChatInput";
import { MessageList } from "./MessageList";
import { useMessages } from "../../hooks/useMessages";

export interface ChatViewProps {
  threadId: string;
}

export function ChatView({ threadId }: ChatViewProps) {
  // Manage input state separately (AI SDK v6 doesn't provide this in useChat)
  const [input, setInput] = useState("");

  // Load persisted messages from LiveStore - this is the source of truth
  const persistedMessages = useMessages(threadId);

  // Convert persisted messages to UIMessage format for display
  const persistedUIMessages: UIMessage[] = useMemo(() => {
    return persistedMessages.map((msg) => ({
      id: msg.id,
      role: msg.role as "user" | "assistant" | "system",
      parts: [{ type: "text" as const, text: msg.content }],
      createdAt: msg.createdAt,
    }));
  }, [persistedMessages]);

  // Create a Set of persisted message IDs for efficient lookup
  const persistedMessageIds = useMemo(() => {
    return new Set(persistedMessages.map((msg) => msg.id));
  }, [persistedMessages]);

  // Create transport with API endpoint
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: { threadId },
      }),
    [threadId],
  );

  // AI SDK streaming - only used for actively streaming messages
  // We don't pass initial messages since we manage display separately
  const {
    messages: streamingMessages,
    status,
    stop,
    addToolResult,
    sendMessage,
  } = useChat({
    id: threadId,
    transport,
  });

  // Check if we have an active streaming assistant message
  const hasStreamingAssistantMessage = useMemo(() => {
    return streamingMessages.some((msg) => msg.role === "assistant");
  }, [streamingMessages]);

  // Merge persisted messages with streaming messages
  // When streaming, we show the streaming version instead of the persisted one
  // to avoid duplicates (they have different IDs but same content)
  const messages: UIMessage[] = useMemo(() => {
    // If we're actively streaming an assistant message, exclude the last
    // persisted assistant message to avoid showing duplicates
    let displayedPersistedMessages = persistedUIMessages;

    if (hasStreamingAssistantMessage && persistedUIMessages.length > 0) {
      // Find the index of the last assistant message (iterate backwards)
      let lastAssistantIndex = -1;
      for (let i = persistedUIMessages.length - 1; i >= 0; i--) {
        if (persistedUIMessages[i].role === "assistant") {
          lastAssistantIndex = i;
          break;
        }
      }

      if (lastAssistantIndex !== -1) {
        // Remove the last assistant message since we're showing the streaming version
        displayedPersistedMessages = [
          ...persistedUIMessages.slice(0, lastAssistantIndex),
          ...persistedUIMessages.slice(lastAssistantIndex + 1),
        ];
      }
    }

    // Get streaming messages (user messages sent via useChat + assistant streaming)
    // Filter out any that somehow match persisted IDs (shouldn't happen but safe)
    const newStreamingMessages = streamingMessages.filter(
      (msg) => !persistedMessageIds.has(msg.id),
    );

    // Combine: persisted messages + streaming messages
    return [...displayedPersistedMessages, ...newStreamingMessages];
  }, [
    persistedUIMessages,
    streamingMessages,
    persistedMessageIds,
    hasStreamingAssistantMessage,
  ]);

  const handleApprove = useCallback(
    (toolCallId: string) => {
      addToolResult({
        toolCallId,
        tool: "unknown", // We don't have the tool name here
        output: { approved: true },
      });
    },
    [addToolResult],
  );

  const handleDeny = useCallback(
    (toolCallId: string) => {
      addToolResult({
        toolCallId,
        tool: "unknown",
        output: { approved: false },
      });
    },
    [addToolResult],
  );

  const handleSubmit = useCallback(
    (e?: { preventDefault?: () => void }) => {
      e?.preventDefault?.();
      if (!input.trim()) return;

      sendMessage({
        role: "user",
        parts: [{ type: "text", text: input }],
      });
      setInput("");
    },
    [input, sendMessage],
  );

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-auto">
        <MessageList
          messages={messages}
          isStreaming={status === "streaming"}
          onApprove={handleApprove}
          onDeny={handleDeny}
        />
      </div>
      <ChatInput
        value={input}
        onChange={setInput}
        onSubmit={handleSubmit}
        onStop={stop}
        disabled={status === "streaming"}
        isStreaming={status === "streaming"}
      />
    </div>
  );
}
