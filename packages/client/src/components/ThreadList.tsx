/**
 * ThreadList Component
 *
 * Displays list of conversation threads in sidebar
 */

import { TextAttributes } from "@opentui/core";
import { useCallback, useEffect, useState } from "react";
import { getState, type State, selectThread, subscribe } from "../store";
import { useThreads } from "../hooks/useLiveStore";

// Module-level state for keyboard navigation
// This allows the parent's global keyboard handler to control navigation
let navigationCallback:
  | ((action: "up" | "down" | "select" | "delete") => void)
  | null = null;

// Module-level state for filter mode
let filterModeCallback: ((action: "start" | "stop") => void) | null = null;

export function setThreadListNavigationCallback(
  callback: typeof navigationCallback,
) {
  navigationCallback = callback;
}

export function setThreadListFilterCallback(
  callback: typeof filterModeCallback,
) {
  filterModeCallback = callback;
}

export function handleThreadListNavigation(key: {
  name: string;
  shift?: boolean;
  ctrl?: boolean;
  meta?: boolean;
}) {
  if (!navigationCallback) return;

  if ((key.name === "j" || key.name === "down") && !key.ctrl && !key.meta) {
    navigationCallback("down");
  } else if (
    (key.name === "k" || key.name === "up") &&
    !key.ctrl &&
    !key.meta
  ) {
    navigationCallback("up");
  } else if (key.name === "return" && !key.ctrl && !key.meta) {
    navigationCallback("select");
  } else if (key.name === "d" && !key.ctrl && !key.meta) {
    navigationCallback("delete");
  } else if (key.name === "/" && !key.ctrl && !key.meta && filterModeCallback) {
    filterModeCallback("start");
  } else if (
    key.name === "escape" &&
    !key.ctrl &&
    !key.meta &&
    filterModeCallback
  ) {
    filterModeCallback("stop");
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
  onDeleteThread?: (threadId: string) => void;
}

export function ThreadList({
  onNewThread,
  onDeleteThread,
}: ThreadListProps = {}) {
  const [state, setState] = useState<State>(getState());
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filterText, setFilterText] = useState("");
  const [isFiltering, setIsFiltering] = useState(false);

  // Subscribe to store changes for UI state only
  useEffect(() => {
    return subscribe(() => setState(getState()));
  }, []);

  const { currentThreadId, focusedPanel } = state;

  // Get threads from LiveStore (reactive)
  const threads = useThreads();

  const isFocused = focusedPanel === "threads";

  // Filter threads based on filterText
  const filteredThreads = filterText
    ? threads.filter((t) =>
        (t.title || t.id).toLowerCase().includes(filterText.toLowerCase()),
      )
    : threads;

  // Handle selection
  const handleSelect = useCallback(
    (index: number) => {
      const thread = filteredThreads[index];
      if (thread) {
        selectThread(thread.id);
      }
    },
    [filteredThreads],
  );

  // Handle deletion
  const handleDelete = useCallback(
    (index: number) => {
      const thread = filteredThreads[index];
      if (thread && onDeleteThread) {
        onDeleteThread(thread.id);
      }
    },
    [filteredThreads, onDeleteThread],
  );

  // Register navigation callback for parent's keyboard handler
  useEffect(() => {
    const callback = (action: "up" | "down" | "select" | "delete") => {
      if (action === "down") {
        setSelectedIndex((prev) =>
          Math.min(prev + 1, filteredThreads.length - 1),
        );
      } else if (action === "up") {
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (action === "select") {
        handleSelect(selectedIndex);
      } else if (action === "delete") {
        handleDelete(selectedIndex);
      }
    };

    setThreadListNavigationCallback(callback);

    return () => {
      setThreadListNavigationCallback(null);
    };
  }, [filteredThreads.length, selectedIndex, handleSelect, handleDelete]);

  // Register filter mode callback for parent's keyboard handler
  useEffect(() => {
    const callback = (action: "start" | "stop") => {
      if (action === "start") {
        setIsFiltering(true);
      } else if (action === "stop") {
        setIsFiltering(false);
        setFilterText("");
      }
    };

    setThreadListFilterCallback(callback);

    return () => {
      setThreadListFilterCallback(null);
    };
  }, []);

  // Update selected index when threads change
  useEffect(() => {
    if (currentThreadId) {
      const index = filteredThreads.findIndex((t) => t.id === currentThreadId);
      if (index !== -1) {
        setSelectedIndex(index);
      }
    }
  }, [currentThreadId, filteredThreads]);

  // Reset selected index when filter changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [filterText]);

  return (
    <box flexDirection="column" flexGrow={1}>
      {/* Header */}
      <box paddingLeft={1} paddingRight={1} marginBottom={1}>
        <text attributes={TextAttributes.BOLD}>Threads</text>
        <text attributes={TextAttributes.DIM}>
          {" "}
          ({filteredThreads.length}
          {filterText && `/${threads.length}`})
        </text>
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

      {/* Filter input */}
      {isFiltering && (
        <box paddingLeft={1} paddingRight={1} marginBottom={1}>
          <text fg="cyan">/</text>
          <input
            value={filterText}
            onInput={setFilterText}
            onSubmit={() => setIsFiltering(false)}
            focused={isFiltering}
          />
        </box>
      )}

      {/* Thread list */}
      <box flexDirection="column" flexGrow={1} overflow="scroll">
        {filteredThreads.length === 0 ? (
          <box paddingLeft={1} paddingRight={1}>
            <text attributes={TextAttributes.DIM}>
              {filterText ? "No matching threads" : "No threads yet"}
            </text>
          </box>
        ) : (
          filteredThreads.map((thread, index) => {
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
            {isFiltering
              ? "Type to filter | Esc: clear filter"
              : "j/k/↑/↓: navigate | Enter: select | d: delete | /: filter | n: new"}
          </text>
        </box>
      )}
    </box>
  );
}
