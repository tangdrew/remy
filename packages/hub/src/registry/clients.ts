/**
 * Client registry for Remy Hub
 *
 * Manages client authentication and registration.
 * Clients are applications that consume the PACS Hub API.
 *
 * Note: Client records are internal hub state and are NOT synced to StreamDB.
 * Only application state (threads, messages, workers, etc.) is synced via the outbox pattern.
 */

import { and, desc, eq } from 'drizzle-orm'
import { generateSecret, hashSecret } from '../auth.js'
import type { HubDatabase } from '../db/drizzle-client.js'
import { clientSubscriptions, clients } from '../db/drizzle-schema.js'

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
 * Global database instance
 */
let _globalDb: HubDatabase | null = null

/**
 * Set the database instance
 */
export function setClientsDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Clients database not initialized. Call setClientsDatabase() first.')
  }
  return _globalDb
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
  const db = getDb()

  // Generate ID and secret
  const id = generateClientId()
  const secret = generateSecret()
  const secretHash = hashSecret(secret)
  const now = new Date().toISOString()

  const clientData = {
    id,
    name: name || null,
    secret_hash: secretHash,
    created_at: now,
  }

  // Insert client (no outbox event - clients are internal hub state, not synced to StreamDB)
  await db.insert(clients).values(clientData)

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
export async function validateClient(id: string, secret: string): Promise<boolean> {
  const db = getDb()

  // Fetch client record
  const [row] = await db.select().from(clients).where(eq(clients.id, id)).limit(1)

  if (!row) {
    // Client not found - still hash the secret to prevent timing attacks
    hashSecret(secret)
    return false
  }

  const storedHash = row.secret_hash
  const providedHash = hashSecret(secret)

  // Use crypto.timingSafeEqual for constant-time comparison
  // Both strings must be converted to Uint8Arrays of equal length
  const encoder = new TextEncoder()
  const storedBuffer = encoder.encode(storedHash)
  const providedBuffer = encoder.encode(providedHash)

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
export async function getClient(id: string): Promise<Client | null> {
  const db = getDb()

  const [row] = await db.select().from(clients).where(eq(clients.id, id)).limit(1)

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
export async function listClients(): Promise<Omit<Client, 'secretHash'>[]> {
  const db = getDb()

  const rows = await db.select().from(clients).orderBy(desc(clients.created_at))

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
  const db = getDb()

  // Check if client exists
  const [existing] = await db.select().from(clients).where(eq(clients.id, id)).limit(1)

  if (!existing) {
    return false
  }

  // Delete client (no outbox event - clients are internal hub state, not synced to StreamDB)
  await db.delete(clients).where(eq(clients.id, id))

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
  const db = getDb()

  // Check if already subscribed
  const [existing] = await db
    .select()
    .from(clientSubscriptions)
    .where(
      and(eq(clientSubscriptions.client_id, clientId), eq(clientSubscriptions.thread_id, threadId))
    )
    .limit(1)

  if (existing) {
    // Already subscribed, nothing to do
    return
  }

  const now = new Date().toISOString()

  // Insert subscription (no outbox event - subscriptions are internal hub state, not synced to StreamDB)
  await db.insert(clientSubscriptions).values({
    client_id: clientId,
    thread_id: threadId,
    subscribed_at: now,
  })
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
  const db = getDb()

  // Check if subscription exists
  const [existing] = await db
    .select()
    .from(clientSubscriptions)
    .where(
      and(eq(clientSubscriptions.client_id, clientId), eq(clientSubscriptions.thread_id, threadId))
    )
    .limit(1)

  if (!existing) {
    return false
  }

  // Delete subscription (no outbox event - subscriptions are internal hub state, not synced to StreamDB)
  await db
    .delete(clientSubscriptions)
    .where(
      and(eq(clientSubscriptions.client_id, clientId), eq(clientSubscriptions.thread_id, threadId))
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
export async function getClientsForThread(threadId: string): Promise<string[]> {
  const db = getDb()

  const rows = await db
    .select()
    .from(clientSubscriptions)
    .where(eq(clientSubscriptions.thread_id, threadId))

  return rows.map((row) => row.client_id)
}

/**
 * Get all threads a client is subscribed to
 *
 * @param clientId - Client ID
 * @returns Array of thread IDs
 */
export async function getThreadsForClient(clientId: string): Promise<string[]> {
  const db = getDb()

  const rows = await db
    .select()
    .from(clientSubscriptions)
    .where(eq(clientSubscriptions.client_id, clientId))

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
  const db = getDb()

  const rows = await db
    .select()
    .from(clientSubscriptions)
    .where(eq(clientSubscriptions.client_id, clientId))

  for (const row of rows) {
    await unsubscribeFromThread(row.client_id, row.thread_id)
  }

  return rows.length
}
