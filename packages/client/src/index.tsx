/**
 * Remy Client TUI
 *
 * Terminal-based UI for interacting with Remy PACS hub
 */

// Setup file-based logging for debugging (logs go to client-debug.log)
const debugLogEnabled = process.env.DEBUG_LOG === "1";
if (debugLogEnabled) {
  const logFile = Bun.file("client-debug.log");
  const writer = logFile.writer();
  const originalLog = console.log;
  const originalError = console.error;

  console.log = (...args: unknown[]) => {
    const timestamp = new Date().toISOString();
    const message = args
      .map((a) =>
        typeof a === "object" ? JSON.stringify(a, null, 2) : String(a),
      )
      .join(" ");
    writer.write(`${timestamp} [LOG] ${message}\n`);
    writer.flush();
  };

  console.error = (...args: unknown[]) => {
    const timestamp = new Date().toISOString();
    const message = args
      .map((a) =>
        typeof a === "object" ? JSON.stringify(a, null, 2) : String(a),
      )
      .join(" ");
    writer.write(`${timestamp} [ERR] ${message}\n`);
    writer.flush();
  };

  console.log("=== Debug logging started ===");
}

import { makeAdapter } from "@livestore/adapter-node";
import { LiveStoreProvider } from "@livestore/react";
import { createCliRenderer, TextAttributes } from "@opentui/core";
import { createRoot, useKeyboard } from "@opentui/react";
import { schema } from "@remy/hub/db";
import { useCallback, useEffect, useState } from "react";
import { ApprovalModal } from "./components/ApprovalModal";
import { ChatView, handleChatViewKey } from "./components/ChatView";
import {
  ThreadList,
  handleThreadListNavigation,
} from "./components/ThreadList";
import { WorkerStatus } from "./components/WorkerStatus";
import { useConnection } from "./hooks/useConnection";
import type { State } from "./store";
import type { Message } from "@remy/core";
import {
  clearError,
  deleteThread,
  getState,
  setFocusedPanel,
  setLoadingMessages,
  setMessages,
  subscribe,
} from "./store";

/**
 * Get connection options from environment
 */
function getConnectionOptions() {
  return {
    hubUrl: process.env.REMY_HUB_URL || "http://localhost:3000",
    clientId: process.env.REMY_CLIENT_ID || "cl_default",
    clientSecret: process.env.REMY_CLIENT_SECRET || "remy_ck_dev",
  };
}

/**
 * Main App component
 */
function App() {
  const [state, setState] = useState<State>(getState());
  const connectionOptions = getConnectionOptions();
  const { send } = useConnection(connectionOptions);

  // Subscribe to store changes
  useEffect(() => {
    return subscribe(() => setState(getState()));
  }, []);

  // Fetch messages when thread is selected
  useEffect(() => {
    const fetchMessages = async () => {
      if (!state.currentThreadId) {
        return;
      }

      setLoadingMessages(true);
      try {
        const url = `${connectionOptions.hubUrl}/threads/${state.currentThreadId}/messages`;
        const response = await fetch(url, {
          headers: {
            Authorization: `Bearer ${connectionOptions.clientSecret}`,
          },
        });

        if (response.ok) {
          const data = (await response.json()) as { messages: Message[] };
          setMessages(data.messages);
        } else {
          console.error("Failed to fetch messages:", response.statusText);
        }
      } catch (error) {
        console.error("Error fetching messages:", error);
      } finally {
        setLoadingMessages(false);
      }
    };

    fetchMessages();
  }, [
    state.currentThreadId,
    connectionOptions.hubUrl,
    connectionOptions.clientSecret,
  ]);

  const {
    pendingApprovals,
    focusedPanel,
    connectionState,
    connectionError,
    error,
  } = state;

  /**
   * Global keyboard handler
   * Routes key events to appropriate components based on focus state
   *
   * KEY DESIGN: When in "input mode" (chat panel focused), we skip all
   * single-character hotkeys so they go to the input field. Only allow:
   * - Tab (panel switching)
   * - Escape (handled by input component)
   * - Modifier-based shortcuts (Ctrl+X, etc.)
   */
  useKeyboard((key) => {
    // Determine if we're in "input mode" - when user is typing in chat
    const isInputMode = focusedPanel === "chat";

    // Clear error on any key if error is showing
    if (error) {
      clearError();
    }

    // Tab: cycle through panels - works in all modes except approval
    if (key.name === "tab" && !key.shift) {
      if (focusedPanel === "approval") {
        return;
      }
      if (focusedPanel === "threads") {
        setFocusedPanel("chat");
      } else if (focusedPanel === "chat") {
        setFocusedPanel("threads");
      }
      return;
    }

    // When in input mode, skip all single-character hotkeys
    // Let them pass through to the input component
    if (isInputMode) {
      // Only handle special keys that make sense in input mode
      // (Escape is handled by the input component directly)
      handleChatKey(key);
      return;
    }

    // === Normal mode hotkeys (not typing in input) ===

    if (key.name === "q" && !key.ctrl && !key.meta) {
      // Quit application
      if (focusedPanel !== "approval") {
        process.exit(0);
      }
      return;
    }

    if (key.name === "n" && !key.ctrl && !key.meta) {
      // New conversation
      if (focusedPanel !== "approval") {
        handleNewConversation();
      }
      return;
    }

    // Route remaining key events to focused component
    if (focusedPanel === "approval") {
      handleApprovalKey(key);
    } else if (focusedPanel === "threads") {
      handleThreadListKey(key);
    }
  });

  /**
   * Handle keyboard events for approval modal
   * Note: handleApprove and handleDeny are defined later, so we can't use them in deps
   */
  const handleApprovalKey = useCallback(
    (key: {
      name: string;
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
    }) => {
      // Get the first pending approval from current state
      const currentState = getState();
      const firstApproval = currentState.pendingApprovals[0];
      if (!firstApproval) {
        return;
      }

      // Route 'a' key to approve, 'd' key to deny
      // We'll send the command directly since handleApprove/handleDeny aren't available yet
      if (key.name === "a" && !key.ctrl && !key.meta) {
        send({
          type: "approval.resolve",
          approvalId: firstApproval.id,
          decision: "approved",
        }).catch((error) => {
          console.error("Failed to approve:", error);
        });
      } else if (key.name === "d" && !key.ctrl && !key.meta) {
        send({
          type: "approval.resolve",
          approvalId: firstApproval.id,
          decision: "denied",
        }).catch((error) => {
          console.error("Failed to deny:", error);
        });
      }
    },
    [send],
  );

  /**
   * Handle keyboard events for ThreadList
   */
  const handleThreadListKey = useCallback(
    (key: {
      name: string;
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
    }) => {
      handleThreadListNavigation(key);
    },
    [],
  );

  /**
   * Handle keyboard events for ChatView
   */
  const handleChatKey = useCallback(
    (key: {
      name: string;
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
    }) => {
      handleChatViewKey(key);
    },
    [],
  );

  /**
   * Handle new conversation creation
   * Sends an empty message with no threadId to create a new thread
   */
  const handleNewConversation = useCallback(() => {
    console.log(
      "[DEBUG] handleNewConversation called - sending message.send command",
    );
    send({
      type: "message.send",
      content: "",
    })
      .then((response) => {
        console.log("[DEBUG] New thread created successfully:", response);
      })
      .catch((error) => {
        // Error already set by send(), just log for debugging
        console.error("Failed to create new thread:", error);
      });
  }, [send]);

  /**
   * Handle sending a message in the current thread
   */
  const handleSendMessage = useCallback(
    (content: string) => {
      if (!state.currentThreadId) {
        console.error("No thread selected");
        return;
      }
      console.log(
        "[DEBUG] Sending message to thread:",
        state.currentThreadId,
        "content:",
        content,
      );
      send({
        type: "message.send",
        threadId: state.currentThreadId,
        content,
      })
        .then((response) => {
          console.log("[DEBUG] Message sent successfully:", response);
        })
        .catch((error) => {
          console.error("Failed to send message:", error);
        });
    },
    [send, state.currentThreadId],
  );

  /**
   * Handle thread deletion
   */
  const handleDeleteThread = useCallback(
    async (threadId: string) => {
      try {
        const url = `${connectionOptions.hubUrl}/threads/${threadId}`;
        await fetch(url, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${connectionOptions.clientSecret}`,
          },
        });
        deleteThread(threadId);
      } catch (error) {
        console.error("Failed to delete thread:", error);
      }
    },
    [connectionOptions],
  );

  /**
   * Handle approval decision
   */
  const handleApprove = useCallback(
    (approvalId: string) => {
      send({
        type: "approval.resolve",
        approvalId,
        decision: "approved",
      }).catch((error) => {
        // Error already set by send(), just log for debugging
        console.error("Failed to approve:", error);
      });
    },
    [send],
  );

  const handleDeny = useCallback(
    (approvalId: string) => {
      send({
        type: "approval.resolve",
        approvalId,
        decision: "denied",
      }).catch((error) => {
        // Error already set by send(), just log for debugging
        console.error("Failed to deny:", error);
      });
    },
    [send],
  );

  return (
    <box flexDirection="column" width="100%" height="100%">
      {/* Connection status bar */}
      {(connectionState === "connecting" ||
        connectionState === "reconnecting" ||
        connectionError) && (
        <box padding={1}>
          {connectionState === "connecting" && (
            <text fg="yellow" attributes={TextAttributes.BOLD}>
              ⚡ Connecting to hub...
            </text>
          )}
          {connectionState === "reconnecting" && (
            <text fg="yellow" attributes={TextAttributes.BOLD}>
              ⚡ {connectionError || "Reconnecting..."}
            </text>
          )}
          {connectionError && connectionState === "connected" && (
            <text fg="red" attributes={TextAttributes.BOLD}>
              ⚠ {connectionError}
            </text>
          )}
        </box>
      )}

      {/* Main content area */}
      <box flexDirection="row" flexGrow={1}>
        {/* Sidebar */}
        <box width={35} borderStyle="single" flexDirection="column">
          <ThreadList
            onNewThread={handleNewConversation}
            onDeleteThread={handleDeleteThread}
          />
          <WorkerStatus />
        </box>

        {/* Main content - Chat area */}
        <box flexGrow={1} flexDirection="column" borderStyle="single">
          <ChatView sendMessage={handleSendMessage} />
        </box>
      </box>

      {/* Error banner at bottom */}
      {error && (
        <box padding={1}>
          <text fg="red" attributes={TextAttributes.BOLD}>
            ✖ Error: {error}
          </text>
          <text attributes={TextAttributes.DIM}>
            {" "}
            (Press any key to dismiss)
          </text>
        </box>
      )}

      {/* Approval modal overlay */}
      {pendingApprovals.length > 0 && (
        <ApprovalModal onApprove={handleApprove} onDeny={handleDeny} />
      )}
    </box>
  );
}

/**
 * Batch updates function for LiveStore
 * React 19 has automatic batching, so this is a simple passthrough
 */
const batchUpdates = (fn: () => void) => fn();

/**
 * Entry point
 */
async function main() {
  const renderer = await createCliRenderer();
  const root = createRoot(renderer);

  // Get data directory from environment or use default
  const dataDir = process.env.REMY_DATA_DIR || ".data";

  // Create LiveStore adapter connected to the same database the hub uses
  const adapter = makeAdapter({
    storage: { type: "fs", baseDirectory: dataDir },
  });

  // Wrap App in LiveStoreProvider to enable reactive database queries
  root.render(
    <LiveStoreProvider
      schema={schema}
      adapter={adapter}
      batchUpdates={batchUpdates}
    >
      <App />
    </LiveStoreProvider>,
  );

  // Handle cleanup on exit
  process.on("SIGINT", () => {
    root.unmount();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    root.unmount();
    process.exit(0);
  });
}

main().catch(console.error);
