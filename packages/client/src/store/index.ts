/**
 * Client UI State Store
 *
 * Simple reactive store for managing UI-only state.
 * Data (threads, messages, approvals, workers) is managed by LiveStore.
 * This store handles:
 * - Connection status
 * - UI state (input, focus, errors)
 * - Current thread selection
 */

/**
 * Connection state
 */
export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting";

/**
 * UI Store state
 * Note: threads, messages, approvals, workers are in LiveStore
 */
export interface State {
  // Connection
  connectionState: ConnectionState;
  connectionError: string | null;

  // Current thread selection
  currentThreadId: string | null;

  // UI state
  isStreaming: boolean;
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
  currentThreadId: null,
  isStreaming: false,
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
  state = { ...state, ...partial };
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
 * Select a thread
 */
export function selectThread(threadId: string | null) {
  setState({ currentThreadId: threadId });
}

/**
 * Set streaming state
 */
export function setStreaming(isStreaming: boolean) {
  setState({ isStreaming });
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
