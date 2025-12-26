/**
 * Client registry for Remy Hub
 *
 * Manages client authentication and registration.
 * Clients are applications that consume the PACS Hub API.
 */

import { generateSecret, hashSecret } from '../auth.js'
import { commitWithSync, events, getCurrentStore, tables } from '../db/client.js'

export interface Client {
  id: string
  name: string | null
  secretHash: string
  createdAt: Date
  subscribedThreads?: string[]
}

export interface ClientRegistration {
  client: Client
  secret: string
}

/**
 * Generate a unique client ID
 *
 * Format: client_<timestamp>_<random>
 */
function generateClientId(): string {
  const timestamp = Date.now().toString(36)
  const random = Math.random().toString(36).substring(2, 8)
  return `client_${timestamp}_${random}`
}

/**
 * Register a new client
 *
 * Creates a new client record with a generated secret.
 * Returns both the client record and the plaintext secret.
 *
 * IMPORTANT: The plaintext secret is only returned once.
 * It must be saved by the caller - it cannot be retrieved later.
 *
 * @param name - Optional human-readable name for the client
 * @returns Client record and plaintext secret
 */
export async function registerClient(name?: string): Promise<ClientRegistration> {
  const store = getCurrentStore()

  // Generate ID and secret
  const id = generateClientId()
  const secret = generateSecret()
  const secretHash = hashSecret(secret)
  const now = new Date().toISOString()

  // Commit the event
  await commitWithSync(
    store,
    events.clientRegistered({
      id,
      name: name || undefined,
      secret_hash: secretHash,
      created_at: now,
    })
  )

  const client: Client = {
    id,
    name: name || null,
    secretHash,
    createdAt: new Date(now),
  }

  return {
    client,
    secret,
  }
}

/**
 * Validate a client's credentials
 *
 * Checks if the provided ID and secret match a registered client.
 * Uses constant-time comparison to prevent timing attacks.
 *
 * @param id - Client ID
 * @param secret - Plaintext secret to validate
 * @returns true if valid, false otherwise
 */
export function validateClient(id: string, secret: string): boolean {
  const store = getCurrentStore()

  // Fetch client record
  const row = store.query(tables.clients.where({ id }).first())

  if (!row) {
    // Client not found - still hash the secret to prevent timing attacks
    hashSecret(secret)
    return false
  }

  const storedHash = row.secret_hash
  const providedHash = hashSecret(secret)

  // Use crypto.timingSafeEqual for constant-time comparison
  // Both strings must be converted to buffers of equal length
  const storedBuffer = Buffer.from(storedHash, 'utf-8')
  const providedBuffer = Buffer.from(providedHash, 'utf-8')

  if (storedBuffer.length !== providedBuffer.length) {
    return false
  }

  return crypto.timingSafeEqual(storedBuffer, providedBuffer)
}

/**
 * Get client by ID
 *
 * @param id - Client ID
 * @returns Client record or null if not found
 */
export function getClient(id: string): Client | null {
  const store = getCurrentStore()

  const row = store.query(tables.clients.where({ id }).first())

  if (!row) {
    return null
  }

  return {
    id: row.id,
    name: row.name,
    secretHash: row.secret_hash,
    createdAt: new Date(row.created_at),
  }
}

/**
 * List all registered clients
 *
 * @returns Array of client records (without secret hashes)
 */
export function listClients(): Omit<Client, 'secretHash'>[] {
  const store = getCurrentStore()

  const rows = store.query(tables.clients.orderBy('created_at', 'desc'))

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: new Date(row.created_at),
  }))
}

/**
 * Delete a client
 *
 * Removes a client from the registry.
 *
 * @param id - Client ID to delete
 * @returns true if deleted, false if not found
 */
export async function deleteClient(id: string): Promise<boolean> {
  const store = getCurrentStore()

  // Check if client exists
  const existing = store.query(tables.clients.where({ id }).first())

  if (!existing) {
    return false
  }

  // Commit delete event
  await commitWithSync(store, events.clientDeleted({ id }))

  return true
}

/**
 * Subscribe a client to a thread
 *
 * Allows a client to receive events for a specific thread.
 * Idempotent - safe to call multiple times for the same client/thread pair.
 *
 * @param clientId - Client ID
 * @param threadId - Thread ID to subscribe to
 */
export async function subscribeToThread(clientId: string, threadId: string): Promise<void> {
  const store = getCurrentStore()

  // Check if already subscribed
  const existing = store.query(
    tables.client_subscriptions.where({ client_id: clientId, thread_id: threadId }).first()
  )

  if (existing) {
    // Already subscribed, nothing to do
    return
  }

  const now = new Date().toISOString()

  await commitWithSync(
    store,
    events.clientSubscriptionCreated({
      client_id: clientId,
      thread_id: threadId,
      subscribed_at: now,
    })
  )
}

/**
 * Unsubscribe a client from a thread
 *
 * Stops a client from receiving events for a specific thread.
 *
 * @param clientId - Client ID
 * @param threadId - Thread ID to unsubscribe from
 * @returns true if unsubscribed, false if not found
 */
export async function unsubscribeFromThread(clientId: string, threadId: string): Promise<boolean> {
  const store = getCurrentStore()

  // Check if subscription exists
  const existing = store.query(
    tables.client_subscriptions.where({ client_id: clientId, thread_id: threadId }).first()
  )

  if (!existing) {
    return false
  }

  await commitWithSync(
    store,
    events.clientSubscriptionDeleted({
      client_id: clientId,
      thread_id: threadId,
    })
  )

  return true
}

/**
 * Get all clients subscribed to a thread
 *
 * Returns client IDs for all clients that are subscribed to the given thread.
 * Used for filtering event broadcasts.
 *
 * @param threadId - Thread ID
 * @returns Array of client IDs
 */
export function getClientsForThread(threadId: string): string[] {
  const store = getCurrentStore()

  const rows = store.query(tables.client_subscriptions.where({ thread_id: threadId }))

  return rows.map((row) => row.client_id)
}

/**
 * Get all threads a client is subscribed to
 *
 * @param clientId - Client ID
 * @returns Array of thread IDs
 */
export function getThreadsForClient(clientId: string): string[] {
  const store = getCurrentStore()

  const rows = store.query(tables.client_subscriptions.where({ client_id: clientId }))

  return rows.map((row) => row.thread_id)
}

/**
 * Unsubscribe a client from all threads
 *
 * Useful for cleanup when a client disconnects.
 *
 * @param clientId - Client ID
 * @returns Number of subscriptions removed
 */
export async function unsubscribeFromAllThreads(clientId: string): Promise<number> {
  const store = getCurrentStore()

  const rows = store.query(tables.client_subscriptions.where({ client_id: clientId }))

  for (const row of rows) {
    await commitWithSync(
      store,
      events.clientSubscriptionDeleted({
        client_id: row.client_id,
        thread_id: row.thread_id,
      })
    )
  }

  return rows.length
}
