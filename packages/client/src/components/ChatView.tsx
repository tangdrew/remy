/**
 * ChatView Component
 *
 * Displays messages and input for the current thread
 */

import { TextAttributes } from "@opentui/core";
import { useEffect, useState } from "react";
import { getState, setInputValue, type State, subscribe } from "../store";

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

export function ChatView({ sendMessage }: ChatViewProps) {
  const [state, setState] = useState<State>(getState());

  // Subscribe to store changes
  useEffect(() => {
    return subscribe(() => setState(getState()));
  }, []);

  const { messages, currentThreadId, isStreaming, inputValue, focusedPanel } =
    state;
  const isFocused = focusedPanel === "chat";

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
      <box flexDirection="column" flexGrow={1} overflow="scroll" padding={1}>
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
          messages.map((message) => (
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
                  {message.createdAt.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </text>
              </box>
              {/* Message content */}
              <box marginLeft={2}>
                <text>{message.content}</text>
              </box>
            </box>
          ))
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
