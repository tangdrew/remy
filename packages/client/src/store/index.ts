/**
 * Client State Store
 *
 * Simple reactive store for managing client state:
 * - Threads list
 * - Current thread messages
 * - Workers status
 * - Pending approvals
 * - Connection status
 */

import type { Approval, Message, Thread, Worker } from "@remy/core";

/**
 * Connection state
 */
export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting";

/**
 * Store state
 */
export interface State {
  // Connection
  connectionState: ConnectionState;
  connectionError: string | null;

  // Threads
  threads: Thread[];
  currentThreadId: string | null;

  // Messages for current thread
  messages: Message[];
  isStreaming: boolean;
  isLoadingMessages: boolean;

  // Workers
  workers: Worker[];

  // Approvals
  pendingApprovals: Approval[];

  // UI state
  inputValue: string;
  focusedPanel: "threads" | "chat" | "approval";
  error: string | null;
}

/**
 * Initial state
 */
const initialState: State = {
  connectionState: "disconnected",
  connectionError: null,
  threads: [],
  currentThreadId: null,
  messages: [],
  isStreaming: false,
  isLoadingMessages: false,
  workers: [],
  pendingApprovals: [],
  inputValue: "",
  focusedPanel: "threads",
  error: null,
};

/**
 * Listeners for state changes
 */
type Listener = () => void;
const listeners = new Set<Listener>();

/**
 * Current state
 */
let state: State = { ...initialState };

/**
 * Get current state
 */
export function getState(): State {
  return state;
}

/**
 * Subscribe to state changes
 */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Notify listeners of state change
 */
function notify() {
  console.log(`[STORE] notify() called, ${listeners.size} listeners`);
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Update state
 */
export function setState(partial: Partial<State>) {
  console.log("[STORE] setState called with keys:", Object.keys(partial));
  const oldMessageCount = state.messages.length;
  state = { ...state, ...partial };
  const newMessageCount = state.messages.length;
  if (oldMessageCount !== newMessageCount) {
    console.log(
      `[STORE] Messages count changed: ${oldMessageCount} -> ${newMessageCount}`,
    );
  }
  notify();
}

// ============================================================================
// Actions
// ============================================================================

/**
 * Set connection state
 */
export function setConnectionState(connectionState: ConnectionState) {
  setState({ connectionState });
}

/**
 * Set threads
 */
export function setThreads(threads: Thread[]) {
  console.log(
    "[DEBUG:STORE] setThreads called with",
    threads.length,
    "threads",
  );
  if (threads.length > 0) {
    console.log(
      "[DEBUG:STORE] Thread IDs:",
      threads.map((t) => t.id),
    );
  }
  setState({ threads });
  console.log(
    "[DEBUG:STORE] State updated, threads count:",
    state.threads.length,
  );
}

/**
 * Add or update a thread
 */
export function upsertThread(thread: Thread) {
  const threads = state.threads.filter((t) => t.id !== thread.id);
  threads.unshift(thread); // Add to front (newest first)
  setState({ threads });
}

/**
 * Select a thread
 */
export function selectThread(threadId: string | null) {
  setState({
    currentThreadId: threadId,
    messages: [], // Clear messages when switching threads
  });
}

/**
 * Delete a thread
 */
export function deleteThread(threadId: string) {
  const threads = state.threads.filter((t) => t.id !== threadId);
  const currentThreadId =
    state.currentThreadId === threadId ? null : state.currentThreadId;
  setState({
    threads,
    currentThreadId,
    messages: currentThreadId === null ? [] : state.messages,
  });
}

/**
 * Set messages for current thread
 */
export function setMessages(messages: Message[]) {
  setState({ messages });
}

/**
 * Add a message (with deduplication)
 */
export function addMessage(message: Message) {
  const now = new Date().toISOString();
  console.log(`[STORE ${now}] addMessage called:`, {
    messageId: message.id,
    messageThreadId: message.threadId,
    currentThreadId: state.currentThreadId,
    role: message.role,
  });

  if (message.threadId === state.currentThreadId) {
    // Check if message already exists (prevent duplicates)
    const exists = state.messages.some((m) => m.id === message.id);
    console.log(
      `[STORE ${now}] Message exists check: ${exists}, current message count: ${state.messages.length}`,
    );
    if (!exists) {
      const newMessages = [...state.messages, message];
      console.log(
        `[STORE ${now}] Adding message, new count: ${newMessages.length}`,
      );
      setState({ messages: newMessages });
    } else {
      console.log(`[STORE ${now}] Message already exists, skipping`);
    }
  } else {
    console.log(
      `[STORE ${now}] Skipping message - threadId mismatch: "${message.threadId}" !== "${state.currentThreadId}"`,
    );
  }
}

/**
 * Set streaming state
 */
export function setStreaming(isStreaming: boolean) {
  setState({ isStreaming });
}

/**
 * Set workers
 */
export function setWorkers(workers: Worker[]) {
  setState({ workers });
}

/**
 * Add a pending approval
 */
export function addApproval(approval: Approval) {
  const pendingApprovals = state.pendingApprovals.filter(
    (a) => a.id !== approval.id,
  );
  pendingApprovals.push(approval);
  setState({ pendingApprovals, focusedPanel: "approval" });
}

/**
 * Remove a pending approval
 */
export function removeApproval(approvalId: string) {
  const pendingApprovals = state.pendingApprovals.filter(
    (a) => a.id !== approvalId,
  );
  const focusedPanel =
    pendingApprovals.length === 0 ? "chat" : state.focusedPanel;
  setState({ pendingApprovals, focusedPanel });
}

/**
 * Set input value
 */
export function setInputValue(inputValue: string) {
  setState({ inputValue });
}

/**
 * Set focused panel
 */
export function setFocusedPanel(focusedPanel: State["focusedPanel"]) {
  setState({ focusedPanel });
}

/**
 * Set connection error
 */
export function setConnectionError(connectionError: string | null) {
  setState({ connectionError });
}

/**
 * Set loading messages state
 */
export function setLoadingMessages(isLoadingMessages: boolean) {
  setState({ isLoadingMessages });
}

/**
 * Set general error
 */
export function setError(error: string | null) {
  setState({ error });
}

/**
 * Clear error
 */
export function clearError() {
  setState({ error: null });
}

/**
 * Reset store to initial state
 */
export function reset() {
  state = { ...initialState };
  notify();
}
