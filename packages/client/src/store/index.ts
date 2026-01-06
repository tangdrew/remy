/**
 * Client UI State Store
 *
 * Migrated to use Durable Streams + TanStack DB for reactive state management.
 * This store handles both:
 * - Data (threads, messages, approvals, workers) via TanStack DB collections
 * - UI state (connection, input, focus, errors) via simple reactive store
 */

import { DurableStream } from '@durable-streams/client'
import { createStreamDB } from '@durable-streams/state'
import { stateSchema } from '@remy/core/state'

/**
 * TanStack DB instance type
 */
export type AppDB = Awaited<ReturnType<typeof createAppDB>>

/**
 * Global DB instance
 */
let dbInstance: AppDB | null = null

/**
 * Create and initialize the StreamDB instance
 *
 * @param streamUrl - The durable stream URL (e.g., http://localhost:4437/v1/stream/state:default)
 * @returns Initialized StreamDB instance
 */
async function createAppDB(streamUrl: string) {
  // Ensure stream exists before connecting
  try {
    const stream = new DurableStream({ url: streamUrl, contentType: 'application/json' })
    const head = await stream.head()
    if (!head) {
      await DurableStream.create({ url: streamUrl, contentType: 'application/json' })
    }
  } catch {
    // Stream might not exist yet, create it
    await DurableStream.create({ url: streamUrl, contentType: 'application/json' })
  }

  // Create StreamDB instance backed by durable stream
  const db = createStreamDB({
    streamOptions: {
      url: streamUrl,
      contentType: 'application/json',
      onError: async (error) => {
        // Check if this is a 410 Gone error (offset too old)
        if ('status' in error && error.status === 410) {
          console.warn('[StreamDB] Offset stale (410), restarting from beginning')
          // Restart from beginning by passing offset=-1 as a query param
          return { params: { offset: '-1' } }
        }
        throw error // Let other errors propagate
      },
    },
    state: stateSchema,
  })

  // Preload initial data
  await db.preload()

  return db
}

/**
 * Initialize the store
 * Must be called before using getDB()
 *
 * @param streamUrl - The durable stream URL
 * @returns Initialized DB instance
 */
export async function initializeStore(streamUrl: string): Promise<AppDB> {
  console.log(`[Store] Initializing with stream URL: ${streamUrl}`)

  dbInstance = await createAppDB(streamUrl)

  console.log('[Store] Initialized successfully')
  return dbInstance
}

/**
 * Get the DB instance
 * Throws if store not initialized
 *
 * @returns DB instance
 */
export function getDB(): AppDB {
  if (!dbInstance) {
    throw new Error('Store not initialized. Call initializeStore() first.')
  }
  return dbInstance
}

/**
 * Close the store and cleanup resources
 */
export function closeStore() {
  if (dbInstance) {
    console.log('[Store] Closing store')
    dbInstance.close()
    dbInstance = null
  }
}

// Re-export state schema for convenience
export { stateSchema }

// ============================================================================
// UI State Management (separate from data)
// ============================================================================

/**
 * Connection state
 */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

/**
 * UI Store state
 * Note: threads, messages, approvals, workers are in TanStack DB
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
