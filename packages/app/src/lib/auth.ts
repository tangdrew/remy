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
 * Uses crypto.subtle.timingSafeEqual when available (Node.js/Bun),
 * falls back to manual constant-time comparison for browser environments.
 *
 * @param a - First string to compare
 * @param b - Second string to compare
 * @returns true if strings are equal, false otherwise
 */
export function timingSafeEqual(a: string, b: string): boolean {
	// If lengths differ, we still need to do constant-time work
	if (a.length !== b.length) {
		// Do a dummy comparison to maintain constant time
		let result = 0;
		for (let i = 0; i < Math.max(a.length, b.length); i++) {
			result |=
				(a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
		}
		return false;
	}

	// Convert strings to buffers for timing-safe comparison
	const encoder = new TextEncoder();
	const bufferA = encoder.encode(a);
	const bufferB = encoder.encode(b);

	// Try crypto.timingSafeEqual first (Node.js/Bun)
	// @ts-expect-error - timingSafeEqual may not exist on Web Crypto API
	if (typeof crypto.timingSafeEqual === "function") {
		try {
			// @ts-expect-error - timingSafeEqual exists in Node.js/Bun
			return crypto.timingSafeEqual(bufferA, bufferB);
		} catch {
			// Fall through to manual comparison
		}
	}

	// Manual constant-time comparison for environments without timingSafeEqual
	let result = 0;
	for (let i = 0; i < bufferA.length; i++) {
		result |= bufferA[i] ^ bufferB[i];
	}
	return result === 0;
}
