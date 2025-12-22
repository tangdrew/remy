/**
 * Remy Client TUI
 *
 * Terminal-based UI for interacting with Remy PACS hub
 */

import { createCliRenderer } from "@opentui/core";
import { createRoot, useKeyboard } from "@opentui/react";
import { useCallback, useEffect, useState } from "react";
import { ApprovalModal } from "./components/ApprovalModal";
import { ChatView } from "./components/ChatView";
import { ThreadList } from "./components/ThreadList";
import { WorkerStatus } from "./components/WorkerStatus";
import { useConnection } from "./hooks/useConnection";
import type { State } from "./store";
import { getState, setFocusedPanel, subscribe } from "./store";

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

  const { pendingApprovals, focusedPanel } = state;

  /**
   * Global keyboard handler
   * Routes key events to appropriate components based on focus state
   */
  useKeyboard((key) => {
    // Global shortcuts that work regardless of focus
    if (key.name === "q" && !key.ctrl && !key.meta) {
      // Quit application (only if not in approval mode)
      if (focusedPanel !== "approval") {
        process.exit(0);
      }
      return;
    }

    if (key.name === "n" && !key.ctrl && !key.meta) {
      // New conversation (global shortcut)
      // To be implemented: create new thread and switch to it
      if (focusedPanel !== "approval") {
        handleNewConversation();
      }
      return;
    }

    if (key.name === "tab" && !key.shift) {
      // Tab: cycle through panels (threads -> chat -> threads)
      if (focusedPanel === "approval") {
        // Don't allow panel switching when approval modal is open
        return;
      }

      if (focusedPanel === "threads") {
        setFocusedPanel("chat");
      } else if (focusedPanel === "chat") {
        setFocusedPanel("threads");
      }
      return;
    }

    // Route key events to focused component
    // Components will implement their own handlers in future tasks
    if (focusedPanel === "approval") {
      // Approval modal has focus - route to approval handler
      handleApprovalKey(key);
    } else if (focusedPanel === "threads") {
      // ThreadList has focus - route to its handler (j/k navigation, Enter to select)
      handleThreadListKey(key);
    } else if (focusedPanel === "chat") {
      // ChatView has focus - route to its handler (text input, Enter to send, Esc to cancel)
      handleChatKey(key);
    }
  });

  /**
   * Handle keyboard events for approval modal
   * To be implemented by worker handling ApprovalModal
   */
  const handleApprovalKey = useCallback(
    (key: {
      name: string;
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
    }) => {
      // Placeholder for approval modal keyboard handler
      // Worker implementing ApprovalModal will add A/D shortcuts here
    },
    [],
  );

  /**
   * Handle keyboard events for ThreadList
   * To be implemented by worker handling ThreadList
   */
  const handleThreadListKey = useCallback(
    (key: {
      name: string;
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
    }) => {
      // Placeholder for ThreadList keyboard handler
      // Worker implementing ThreadList will add j/k navigation, Enter to select
    },
    [],
  );

  /**
   * Handle keyboard events for ChatView
   * To be implemented by worker handling ChatView
   */
  const handleChatKey = useCallback(
    (key: {
      name: string;
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
    }) => {
      // Placeholder for ChatView keyboard handler
      // Worker implementing ChatView will add text input, Enter to send, Esc, etc.
    },
    [],
  );

  /**
   * Handle new conversation creation
   * To be implemented by worker handling thread creation
   */
  const handleNewConversation = useCallback(() => {
    // Placeholder for new conversation handler
    // Will send message to create new thread
  }, []);

  /**
   * Handle approval decision
   */
  const handleApprove = useCallback(
    (approvalId: string) => {
      send({
        type: "approval.resolve",
        approvalId,
        decision: "approved",
      }).catch(console.error);
    },
    [send],
  );

  const handleDeny = useCallback(
    (approvalId: string) => {
      send({
        type: "approval.resolve",
        approvalId,
        decision: "denied",
      }).catch(console.error);
    },
    [send],
  );

  return (
    <box flexDirection="row" width="100%" height="100%">
      {/* Sidebar */}
      <box width={35} borderStyle="single" flexDirection="column">
        <ThreadList />
        <WorkerStatus />
      </box>

      {/* Main content */}
      <box flexGrow={1} flexDirection="column">
        <ChatView />
      </box>

      {/* Approval modal overlay */}
      {pendingApprovals.length > 0 && (
        <ApprovalModal onApprove={handleApprove} onDeny={handleDeny} />
      )}
    </box>
  );
}

/**
 * Entry point
 */
async function main() {
  const renderer = await createCliRenderer();
  const root = createRoot(renderer);

  root.render(<App />);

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
