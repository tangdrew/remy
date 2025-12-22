/**
 * Client registry for Remy Hub
 *
 * Manages client authentication and registration.
 * Clients are applications that consume the PACS Hub API.
 */

import { generateSecret, hashSecret } from '../auth.js'
import { getDatabase } from '../db/client.js'

export interface Client {
  id: string
  name: string | null
  secretHash: string
  createdAt: Date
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
  const db = await getDatabase()

  // Generate ID and secret
  const id = generateClientId()
  const secret = generateSecret()
  const secretHash = hashSecret(secret)

  // Insert into database
  const result = await db.query<Client>(
    `INSERT INTO clients (id, name, secret_hash, created_at)
     VALUES ($1, $2, $3, NOW())
     RETURNING id, name, secret_hash as "secretHash", created_at as "createdAt"`,
    [id, name || null, secretHash]
  )

  const client = result.rows[0]

  if (!client) {
    throw new Error('Failed to register client')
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
  const db = await getDatabase()

  // Fetch client record
  const result = await db.query<{ secret_hash: string }>(
    `SELECT secret_hash FROM clients WHERE id = $1`,
    [id]
  )

  const row = result.rows[0]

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
export async function getClient(id: string): Promise<Client | null> {
  const db = await getDatabase()

  const result = await db.query<Client>(
    `SELECT id, name, secret_hash as "secretHash", created_at as "createdAt"
     FROM clients
     WHERE id = $1`,
    [id]
  )

  return result.rows[0] || null
}

/**
 * List all registered clients
 *
 * @returns Array of client records (without secret hashes)
 */
export async function listClients(): Promise<Omit<Client, 'secretHash'>[]> {
  const db = await getDatabase()

  const result = await db.query<Omit<Client, 'secretHash'>>(
    `SELECT id, name, created_at as "createdAt"
     FROM clients
     ORDER BY created_at DESC`
  )

  return result.rows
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
  const db = await getDatabase()

  const result = await db.query(`DELETE FROM clients WHERE id = $1 RETURNING id`, [id])

  return result.rows.length > 0
}
