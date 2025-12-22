/**
 * Client registry for Remy Hub
 *
 * Manages client authentication and registration.
 * Clients are applications that consume the PACS Hub API.
 */

import { generateSecret, hashSecret } from "../auth.js";
import { getDatabase } from "../db/client.js";

export interface Client {
  id: string;
  name: string | null;
  secretHash: string;
  createdAt: Date;
  subscribedThreads?: string[];
}

export interface ClientRegistration {
  client: Client;
  secret: string;
}

/**
 * Generate a unique client ID
 *
 * Format: client_<timestamp>_<random>
 */
function generateClientId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `client_${timestamp}_${random}`;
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
export async function registerClient(
  name?: string,
): Promise<ClientRegistration> {
  const db = await getDatabase();

  // Generate ID and secret
  const id = generateClientId();
  const secret = generateSecret();
  const secretHash = hashSecret(secret);

  // Insert into database
  const result = await db.query<Client>(
    `INSERT INTO clients (id, name, secret_hash, created_at)
     VALUES ($1, $2, $3, NOW())
     RETURNING id, name, secret_hash as "secretHash", created_at as "createdAt"`,
    [id, name || null, secretHash],
  );

  const client = result.rows[0];

  if (!client) {
    throw new Error("Failed to register client");
  }

  return {
    client,
    secret,
  };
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
export async function validateClient(
  id: string,
  secret: string,
): Promise<boolean> {
  const db = await getDatabase();

  // Fetch client record
  const result = await db.query<{ secret_hash: string }>(
    `SELECT secret_hash FROM clients WHERE id = $1`,
    [id],
  );

  const row = result.rows[0];

  if (!row) {
    // Client not found - still hash the secret to prevent timing attacks
    hashSecret(secret);
    return false;
  }

  const storedHash = row.secret_hash;
  const providedHash = hashSecret(secret);

  // Use crypto.timingSafeEqual for constant-time comparison
  // Both strings must be converted to buffers of equal length
  const storedBuffer = Buffer.from(storedHash, "utf-8");
  const providedBuffer = Buffer.from(providedHash, "utf-8");

  if (storedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(storedBuffer, providedBuffer);
}

/**
 * Get client by ID
 *
 * @param id - Client ID
 * @returns Client record or null if not found
 */
export async function getClient(id: string): Promise<Client | null> {
  const db = await getDatabase();

  const result = await db.query<Client>(
    `SELECT id, name, secret_hash as "secretHash", created_at as "createdAt"
     FROM clients
     WHERE id = $1`,
    [id],
  );

  return result.rows[0] || null;
}

/**
 * List all registered clients
 *
 * @returns Array of client records (without secret hashes)
 */
export async function listClients(): Promise<Omit<Client, "secretHash">[]> {
  const db = await getDatabase();

  const result = await db.query<Omit<Client, "secretHash">>(
    `SELECT id, name, created_at as "createdAt"
     FROM clients
     ORDER BY created_at DESC`,
  );

  return result.rows;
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
  const db = await getDatabase();

  const result = await db.query(
    `DELETE FROM clients WHERE id = $1 RETURNING id`,
    [id],
  );

  return result.rows.length > 0;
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
export async function subscribeToThread(
  clientId: string,
  threadId: string,
): Promise<void> {
  const db = await getDatabase();

  await db.query(
    `INSERT INTO client_subscriptions (client_id, thread_id)
     VALUES ($1, $2)
     ON CONFLICT (client_id, thread_id) DO NOTHING`,
    [clientId, threadId],
  );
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
export async function unsubscribeFromThread(
  clientId: string,
  threadId: string,
): Promise<boolean> {
  const db = await getDatabase();

  const result = await db.query(
    `DELETE FROM client_subscriptions
     WHERE client_id = $1 AND thread_id = $2
     RETURNING client_id`,
    [clientId, threadId],
  );

  return result.rows.length > 0;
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
  const db = await getDatabase();

  const result = await db.query<{ client_id: string }>(
    `SELECT client_id FROM client_subscriptions WHERE thread_id = $1`,
    [threadId],
  );

  return result.rows.map((row) => row.client_id);
}

/**
 * Get all threads a client is subscribed to
 *
 * @param clientId - Client ID
 * @returns Array of thread IDs
 */
export async function getThreadsForClient(clientId: string): Promise<string[]> {
  const db = await getDatabase();

  const result = await db.query<{ thread_id: string }>(
    `SELECT thread_id FROM client_subscriptions WHERE client_id = $1`,
    [clientId],
  );

  return result.rows.map((row) => row.thread_id);
}

/**
 * Unsubscribe a client from all threads
 *
 * Useful for cleanup when a client disconnects.
 *
 * @param clientId - Client ID
 * @returns Number of subscriptions removed
 */
export async function unsubscribeFromAllThreads(
  clientId: string,
): Promise<number> {
  const db = await getDatabase();

  const result = await db.query(
    `DELETE FROM client_subscriptions WHERE client_id = $1 RETURNING client_id`,
    [clientId],
  );

  return result.rows.length;
}
