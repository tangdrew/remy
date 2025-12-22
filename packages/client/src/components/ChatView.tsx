/**
 * ChatView Component
 *
 * Displays messages and input for the current thread
 */

import { TextAttributes } from "@opentui/core";
import { useEffect, useState } from "react";
import { getState, setInputValue, type State, subscribe } from "../store";

// Module-level state for keyboard handling
// This allows the parent's global keyboard handler to control chat input
let chatViewCallback: ((action: "clear") => void) | null = null;

export function setChatViewCallback(callback: typeof chatViewCallback) {
  chatViewCallback = callback;
}

export function handleChatViewKey(key: {
  name: string;
  shift?: boolean;
  ctrl?: boolean;
  meta?: boolean;
}) {
  if (!chatViewCallback) return;

  if (key.name === "escape" && !key.ctrl && !key.meta) {
    chatViewCallback("clear");
  }
}

export interface ChatViewProps {
  sendMessage?: (content: string) => void;
}

/**
 * Format role for display
 */
function getRolePrefix(role: string): string {
  switch (role) {
    case "user":
      return "You";
    case "assistant":
      return "Remy";
    case "system":
      return "System";
    default:
      return role;
  }
}

/**
 * Get role foreground color
 */
function getRoleFg(role: string): string | undefined {
  switch (role) {
    case "user":
      return "cyan";
    case "assistant":
      return "green";
    case "system":
      return "yellow";
    default:
      return undefined;
  }
}

/**
 * Format time for display
 * Handles both Date objects and ISO string dates (from JSON)
 */
function formatTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatView({ sendMessage }: ChatViewProps) {
  const [state, setState] = useState<State>(getState());

  // Subscribe to store changes
  useEffect(() => {
    console.log("[ChatView] Subscribing to store changes");
    return subscribe(() => {
      const newState = getState();
      console.log(
        "[ChatView] Store changed, messages count:",
        newState.messages.length,
      );
      setState(newState);
    });
  }, []);

  const {
    messages,
    currentThreadId,
    isStreaming,
    isLoadingMessages,
    inputValue,
    focusedPanel,
  } = state;
  const isFocused = focusedPanel === "chat";

  // Register callback for parent's keyboard handler
  useEffect(() => {
    const callback = (action: "clear") => {
      if (action === "clear") {
        setInputValue("");
      }
    };

    setChatViewCallback(callback);

    return () => {
      setChatViewCallback(null);
    };
  }, []);

  /**
   * Handle input value changes
   */
  const handleInputChange = (value: string) => {
    setInputValue(value);
  };

  /**
   * Handle Enter key - send message
   */
  const handleSubmit = (value: string) => {
    // Prevent sending empty messages
    if (!value.trim()) {
      return;
    }

    // Send message if handler provided
    if (sendMessage) {
      sendMessage(value);
    }

    // Clear input after sending
    setInputValue("");
  };

  // No thread selected
  if (!currentThreadId) {
    return (
      <box
        flexDirection="column"
        flexGrow={1}
        alignItems="center"
        justifyContent="center"
      >
        <text attributes={TextAttributes.DIM}>
          Select a thread to view messages
        </text>
        <text attributes={TextAttributes.DIM}>
          or press 'n' to start a new conversation
        </text>
      </box>
    );
  }

  return (
    <box flexDirection="column" flexGrow={1} width="100%">
      {/* Messages area */}
      {messages.length === 0 ? (
        <box
          flexDirection="column"
          alignItems="center"
          justifyContent="center"
          flexGrow={1}
          width="100%"
        >
          <text attributes={TextAttributes.DIM}>No messages yet</text>
          <text attributes={TextAttributes.DIM}>
            Type a message below to start the conversation
          </text>
        </box>
      ) : (
        <box flexDirection="column" flexGrow={1} overflow="scroll" padding={1}>
          {messages.map((message) => (
            <box key={message.id} flexDirection="column" marginBottom={1}>
              {/* Message header */}
              <box>
                <text
                  fg={getRoleFg(message.role)}
                  attributes={TextAttributes.BOLD}
                >
                  {getRolePrefix(message.role)}
                </text>
                <text attributes={TextAttributes.DIM}>
                  {" "}
                  {formatTime(message.createdAt)}
                </text>
              </box>
              {/* Message content */}
              <box marginLeft={2}>
                <text>{message.content}</text>
              </box>
            </box>
          ))}

          {/* Loading messages indicator */}
          {isLoadingMessages && (
            <box marginTop={1}>
              <text fg="yellow" attributes={TextAttributes.DIM}>
                Loading messages...
              </text>
            </box>
          )}

          {/* Streaming indicator */}
          {isStreaming && (
            <box marginTop={1}>
              <text fg="yellow" attributes={TextAttributes.DIM}>
                Remy is thinking...
              </text>
            </box>
          )}
        </box>
      )}

      {/* Input area */}
      <box
        borderStyle="single"
        borderColor={isFocused ? "blue" : "gray"}
        padding={1}
        width="100%"
      >
        <text fg="cyan">&gt; </text>
        <input
          value={inputValue}
          placeholder="Type your message..."
          focused={isFocused}
          onInput={handleInputChange}
          onSubmit={handleSubmit}
          flexGrow={1}
        />
      </box>

      {/* Help text */}
      {isFocused && (
        <box padding={1}>
          <text attributes={TextAttributes.DIM}>
            Enter: send | Tab: switch panel | Esc: cancel
          </text>
        </box>
      )}
    </box>
  );
}
