/**
 * ThreadList Component
 *
 * Displays list of conversation threads in sidebar
 */

import { TextAttributes } from "@opentui/core";
import { useCallback, useEffect, useState } from "react";
import { getState, type State, selectThread, subscribe } from "../store";

// Module-level state for keyboard navigation
// This allows the parent's global keyboard handler to control navigation
let navigationCallback: ((action: "up" | "down" | "select") => void) | null =
  null;

export function setThreadListNavigationCallback(
  callback: typeof navigationCallback,
) {
  navigationCallback = callback;
}

export function handleThreadListNavigation(key: {
  name: string;
  shift?: boolean;
  ctrl?: boolean;
  meta?: boolean;
}) {
  if (!navigationCallback) return;

  if (key.name === "j" && !key.ctrl && !key.meta) {
    navigationCallback("down");
  } else if (key.name === "k" && !key.ctrl && !key.meta) {
    navigationCallback("up");
  } else if (key.name === "return" && !key.ctrl && !key.meta) {
    navigationCallback("select");
  }
}

/**
 * Format date for display
 * Handles both Date objects and ISO string dates (from JSON)
 */
function formatDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } else if (days === 1) {
    return "Yesterday";
  } else if (days < 7) {
    return d.toLocaleDateString([], { weekday: "short" });
  } else {
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  }
}

/**
 * Get status indicator
 */
function getStatusIndicator(status: string): string {
  switch (status) {
    case "active":
      return "*";
    case "completed":
      return "+";
    case "error":
      return "!";
    case "cancelled":
      return "x";
    default:
      return " ";
  }
}

export interface ThreadListProps {
  onNewThread?: () => void;
}

export function ThreadList({ onNewThread }: ThreadListProps = {}) {
  const [state, setState] = useState<State>(getState());
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Subscribe to store changes
  useEffect(() => {
    return subscribe(() => setState(getState()));
  }, []);

  const { threads, currentThreadId, focusedPanel } = state;
  const isFocused = focusedPanel === "threads";

  // Handle selection
  const handleSelect = useCallback(
    (index: number) => {
      const thread = threads[index];
      if (thread) {
        selectThread(thread.id);
      }
    },
    [threads],
  );

  // Register navigation callback for parent's keyboard handler
  useEffect(() => {
    const callback = (action: "up" | "down" | "select") => {
      if (action === "down") {
        setSelectedIndex((prev) => Math.min(prev + 1, threads.length - 1));
      } else if (action === "up") {
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (action === "select") {
        handleSelect(selectedIndex);
      }
    };

    setThreadListNavigationCallback(callback);

    return () => {
      setThreadListNavigationCallback(null);
    };
  }, [threads.length, selectedIndex, handleSelect]);

  // Update selected index when threads change
  useEffect(() => {
    if (currentThreadId) {
      const index = threads.findIndex((t) => t.id === currentThreadId);
      if (index !== -1) {
        setSelectedIndex(index);
      }
    }
  }, [currentThreadId, threads]);

  return (
    <box flexDirection="column" flexGrow={1}>
      {/* Header */}
      <box paddingLeft={1} paddingRight={1} marginBottom={1}>
        <text attributes={TextAttributes.BOLD}>Threads</text>
        <text attributes={TextAttributes.DIM}> ({threads.length})</text>
      </box>

      {/* New Thread button */}
      {onNewThread && (
        <box
          paddingLeft={1}
          paddingRight={1}
          marginBottom={1}
          onMouseDown={onNewThread}
        >
          <text attributes={TextAttributes.BOLD} fg="green">
            [ + New Thread ]
          </text>
        </box>
      )}

      {/* Thread list */}
      <box flexDirection="column" flexGrow={1} overflow="scroll">
        {threads.length === 0 ? (
          <box paddingLeft={1} paddingRight={1}>
            <text attributes={TextAttributes.DIM}>No threads yet</text>
          </box>
        ) : (
          threads.map((thread, index) => {
            const isSelected = index === selectedIndex;
            const isCurrent = thread.id === currentThreadId;

            return (
              <box
                key={thread.id}
                paddingLeft={1}
                paddingRight={1}
                backgroundColor={
                  isSelected && isFocused
                    ? "blue"
                    : isCurrent
                      ? "gray"
                      : undefined
                }
                onMouseDown={() => {
                  setSelectedIndex(index);
                  handleSelect(index);
                }}
              >
                <text attributes={isCurrent ? TextAttributes.BOLD : undefined}>
                  {getStatusIndicator(thread.status)}{" "}
                  {thread.title || thread.id.slice(0, 12)}
                </text>
                <text attributes={TextAttributes.DIM}>
                  {" "}
                  {formatDate(thread.createdAt)}
                </text>
              </box>
            );
          })
        )}
      </box>

      {/* Footer hint */}
      {isFocused && (
        <box paddingLeft={1} paddingRight={1} marginTop={1}>
          <text attributes={TextAttributes.DIM}>
            j/k: navigate | Enter: select | n: new
          </text>
        </box>
      )}
    </box>
  );
}
