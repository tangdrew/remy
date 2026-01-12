/**
 * Worker Authentication Utilities
 *
 * Shared authentication helpers for worker API endpoints.
 * Validates worker secrets against stored SHA-256 hashes.
 */

import { createHash } from 'crypto'
import { eq } from 'drizzle-orm'
import { createDrizzleDatabase } from '../../../db/drizzle-client'
import { workers } from '../../../db/drizzle-schema'

/**
 * Hash a secret using SHA-256 (consistent with register.ts)
 */
function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex')
}

/**
 * Validate a worker's secret against the stored hash
 *
 * @param workerId - The worker's ID
 * @param secret - The plaintext secret to validate
 * @returns true if the secret matches the stored hash, false otherwise
 */
export async function validateWorkerSecret(workerId: string, secret: string): Promise<boolean> {
  try {
    const db = createDrizzleDatabase()

    // Query the worker's secret hash
    const [worker] = await db
      .select({ secret_hash: workers.secret_hash })
      .from(workers)
      .where(eq(workers.id, workerId))
      .limit(1)

    if (!worker) {
      return false
    }

    // Hash the provided secret and compare
    const providedHash = hashSecret(secret)
    return providedHash === worker.secret_hash
  } catch (error) {
    console.error('[worker.auth] Error validating secret:', error)
    return false
  }
}
