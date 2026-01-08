/**
 * Client UI State Store
 *
 * NOTE: This client package is deprecated in favor of Zero (@rocicorp/zero).
 * Use Zero client from packages/web/src/store/zero.tsx instead.
 *
 * This file now only provides basic UI state management for legacy components.
 */

// ============================================================================
// Database stubs (deprecated - use Zero instead)
// ============================================================================

/**
 * Stub AppDB type for backward compatibility
 * NOTE: This type is deprecated and non-functional.
 * The collections property existed in the old pre-Zero implementation.
 */
export type AppDB = {
  close: () => void
  collections: never
}

/**
 * Initialize the store (deprecated stub)
 * Throws error directing users to Zero implementation
 */
export async function initializeStore(_streamUrl: string): Promise<AppDB> {
  throw new Error(
    'Client package is deprecated. Use Zero client from packages/web/src/store/zero.tsx instead.'
  )
}

/**
 * Get the DB instance (deprecated stub)
 * Throws error directing users to Zero implementation
 */
export function getDB(): AppDB {
  throw new Error(
    'Client package is deprecated. Use Zero client from packages/web/src/store/zero.tsx instead.'
  )
}

// ============================================================================
// UI State Management (separate from data)
// ============================================================================

/**
 * Connection state
 */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

/**
 * UI Store state
 * Note: threads, messages, approvals, workers are in Zero
 */
export interface State {
  // Connection
  connectionState: ConnectionState
  connectionError: string | null

  // Current thread selection
  currentThreadId: string | null

  // UI state
  isStreaming: boolean
  inputValue: string
  focusedPanel: 'threads' | 'chat' | 'approval'
  error: string | null
}

/**
 * Initial state
 */
const initialState: State = {
  connectionState: 'disconnected',
  connectionError: null,
  currentThreadId: null,
  isStreaming: false,
  inputValue: '',
  focusedPanel: 'threads',
  error: null,
}

/**
 * Listeners for state changes
 */
type Listener = () => void
const listeners = new Set<Listener>()

/**
 * Current state
 */
let state: State = { ...initialState }

/**
 * Get current state
 */
export function getState(): State {
  return state
}

/**
 * Subscribe to state changes
 */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Notify listeners of state change
 */
function notify() {
  console.log(`[STORE] notify() called, ${listeners.size} listeners`)
  for (const listener of listeners) {
    listener()
  }
}

/**
 * Update state
 */
export function setState(partial: Partial<State>) {
  state = { ...state, ...partial }
  notify()
}

// ============================================================================
// Actions
// ============================================================================

/**
 * Set connection state
 */
export function setConnectionState(connectionState: ConnectionState) {
  setState({ connectionState })
}

/**
 * Select a thread
 */
export function selectThread(threadId: string | null) {
  setState({ currentThreadId: threadId })
}

/**
 * Set streaming state
 */
export function setStreaming(isStreaming: boolean) {
  setState({ isStreaming })
}

/**
 * Set input value
 */
export function setInputValue(inputValue: string) {
  setState({ inputValue })
}

/**
 * Set focused panel
 */
export function setFocusedPanel(focusedPanel: State['focusedPanel']) {
  setState({ focusedPanel })
}

/**
 * Set connection error
 */
export function setConnectionError(connectionError: string | null) {
  setState({ connectionError })
}

/**
 * Set general error
 */
export function setError(error: string | null) {
  setState({ error })
}

/**
 * Clear error
 */
export function clearError() {
  setState({ error: null })
}

/**
 * Reset store to initial state
 */
export function reset() {
  state = { ...initialState }
  notify()
}
