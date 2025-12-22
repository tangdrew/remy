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

import type { Thread, Message, Worker, Approval } from '@remy/core'

/**
 * Connection state
 */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

/**
 * Store state
 */
export interface State {
  // Connection
  connectionState: ConnectionState

  // Threads
  threads: Thread[]
  currentThreadId: string | null

  // Messages for current thread
  messages: Message[]
  isStreaming: boolean

  // Workers
  workers: Worker[]

  // Approvals
  pendingApprovals: Approval[]

  // UI state
  inputValue: string
  focusedPanel: 'threads' | 'chat' | 'approval'
}

/**
 * Initial state
 */
const initialState: State = {
  connectionState: 'disconnected',
  threads: [],
  currentThreadId: null,
  messages: [],
  isStreaming: false,
  workers: [],
  pendingApprovals: [],
  inputValue: '',
  focusedPanel: 'threads',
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
 * Set threads
 */
export function setThreads(threads: Thread[]) {
  setState({ threads })
}

/**
 * Add or update a thread
 */
export function upsertThread(thread: Thread) {
  const threads = state.threads.filter((t) => t.id !== thread.id)
  threads.unshift(thread) // Add to front (newest first)
  setState({ threads })
}

/**
 * Select a thread
 */
export function selectThread(threadId: string | null) {
  setState({
    currentThreadId: threadId,
    messages: [], // Clear messages when switching threads
  })
}

/**
 * Set messages for current thread
 */
export function setMessages(messages: Message[]) {
  setState({ messages })
}

/**
 * Add a message
 */
export function addMessage(message: Message) {
  if (message.threadId === state.currentThreadId) {
    setState({ messages: [...state.messages, message] })
  }
}

/**
 * Set streaming state
 */
export function setStreaming(isStreaming: boolean) {
  setState({ isStreaming })
}

/**
 * Set workers
 */
export function setWorkers(workers: Worker[]) {
  setState({ workers })
}

/**
 * Add a pending approval
 */
export function addApproval(approval: Approval) {
  const pendingApprovals = state.pendingApprovals.filter((a) => a.id !== approval.id)
  pendingApprovals.push(approval)
  setState({ pendingApprovals, focusedPanel: 'approval' })
}

/**
 * Remove a pending approval
 */
export function removeApproval(approvalId: string) {
  const pendingApprovals = state.pendingApprovals.filter((a) => a.id !== approvalId)
  const focusedPanel = pendingApprovals.length === 0 ? 'chat' : state.focusedPanel
  setState({ pendingApprovals, focusedPanel })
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
 * Reset store to initial state
 */
export function reset() {
  state = { ...initialState }
  notify()
}
