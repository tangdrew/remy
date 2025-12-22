/**
 * Authentication utilities for Remy Hub
 *
 * Supports:
 * - PSK (Pre-Shared Key) authentication via Bearer tokens
 * - Localhost bypass for local development
 * - SHA-256 hashing for secret storage
 */

/**
 * Check if a request originates from localhost
 *
 * Allows bypassing authentication for local connections.
 * Works with both IPv4 (127.0.0.1) and IPv6 (::1) localhost.
 */
export function isLocalConnection(req: Request): boolean {
  // In browser/edge environments, we don't have direct socket access
  // This is a placeholder - actual implementation depends on server context
  const url = new URL(req.url)
  const hostname = url.hostname

  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  )
}

/**
 * Validate a Bearer token from Authorization header
 *
 * Expected format: "Bearer <token>"
 * Token format: "<type>:<id>:<secret>"
 *
 * @returns Object with type and id if valid, null otherwise
 */
export async function validateBearerToken(
  token: string
): Promise<{ type: 'worker' | 'client'; id: string } | null> {
  // Remove "Bearer " prefix if present
  const cleanToken = token.startsWith('Bearer ') ? token.substring(7) : token

  // Parse token format: type:id:secret
  const parts = cleanToken.split(':')
  if (parts.length !== 3) {
    return null
  }

  const [type, id, _secret] = parts

  // Validate type
  if (type !== 'worker' && type !== 'client') {
    return null
  }

  // Ensure id is present
  if (!id) {
    return null
  }

  // Return parsed token info (actual validation against DB happens in registry)
  return { type, id }
}

/**
 * Hash a secret using SHA-256
 *
 * Used for storing secrets securely in the database.
 * Returns hex-encoded hash string.
 */
export function hashSecret(secret: string): string {
  // Use Web Crypto API (available in Bun)
  const encoder = new TextEncoder()
  const data = encoder.encode(secret)

  // Synchronous SHA-256 using Bun's crypto
  const hasher = new Bun.CryptoHasher('sha256')
  hasher.update(data)
  return hasher.digest('hex')
}

/**
 * Generate a cryptographically secure random secret
 *
 * Creates a 32-byte (256-bit) random value encoded as hex.
 * Suitable for use as PSK secrets.
 */
export function generateSecret(): string {
  // Generate 32 random bytes
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)

  // Convert to hex string
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
