/**
 * Authentication utilities for Remy App
 *
 * Supports:
 * - PSK (Pre-Shared Key) authentication via Bearer tokens
 * - SHA-256 hashing for secret storage using Web Crypto API
 * - Timing-safe string comparison
 */

/**
 * Hash a secret using SHA-256 with Web Crypto API
 *
 * Used for storing secrets securely in the database.
 * Returns hex-encoded hash string.
 *
 * Note: Uses Web Crypto API instead of Bun.CryptoHasher for portability.
 */
export async function hashSecret(secret: string): Promise<string> {
	const encoder = new TextEncoder();
	const data = encoder.encode(secret);
	const hashBuffer = await crypto.subtle.digest("SHA-256", data);
	const hashArray = Array.from(new Uint8Array(hashBuffer));
	return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Validate a Bearer token from Authorization header
 *
 * Expected format: "Bearer worker:<workerId>:<secret>"
 *
 * @returns Object with workerId and secret if valid, null otherwise
 */
export function validateBearerToken(
	header: string | null,
): { workerId: string; secret: string } | null {
	if (!header?.startsWith("Bearer worker:")) {
		return null;
	}

	// Remove "Bearer worker:" prefix
	const tokenPart = header.slice("Bearer worker:".length);
	const parts = tokenPart.split(":");

	if (parts.length !== 2) {
		return null;
	}

	const [workerId, secret] = parts;

	// Ensure both parts are present
	if (!workerId || !secret) {
		return null;
	}

	return { workerId, secret };
}

/**
 * Timing-safe string comparison
 *
 * Prevents timing attacks by ensuring the comparison always takes
 * the same amount of time regardless of where strings differ.
 *
 * @param a - First string to compare
 * @param b - Second string to compare
 * @returns true if strings are equal, false otherwise
 */
export function timingSafeEqual(a: string, b: string): boolean {
	// If lengths differ, perform dummy comparison to maintain constant time
	if (a.length !== b.length) {
		// Create a dummy buffer and perform comparison to burn time
		const dummyA = new Uint8Array(32);
		const dummyB = new Uint8Array(32);
		try {
			crypto.timingSafeEqual(dummyA, dummyB);
		} catch {
			// Ignore error - we're just maintaining constant time
		}
		return false;
	}

	// Convert strings to buffers for timing-safe comparison
	const encoder = new TextEncoder();
	const bufferA = encoder.encode(a);
	const bufferB = encoder.encode(b);

	try {
		return crypto.timingSafeEqual(bufferA, bufferB);
	} catch {
		return false;
	}
}
