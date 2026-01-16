/**
 * Tests for authentication utilities
 */

import { describe, expect, test } from "bun:test";
import { hashSecret, timingSafeEqual, validateBearerToken } from "./auth";

describe("Authentication Utilities", () => {
	describe("hashSecret", () => {
		test("returns a hex-encoded SHA-256 hash", async () => {
			const secret = "test-secret-123";
			const hash = await hashSecret(secret);

			// SHA-256 produces 32 bytes = 64 hex characters
			expect(hash.length).toBe(64);
			expect(/^[0-9a-f]+$/.test(hash)).toBe(true);
		});

		test("produces same hash for same input", async () => {
			const secret = "consistent-secret";
			const hash1 = await hashSecret(secret);
			const hash2 = await hashSecret(secret);

			expect(hash1).toBe(hash2);
		});

		test("produces different hash for different input", async () => {
			const hash1 = await hashSecret("secret1");
			const hash2 = await hashSecret("secret2");

			expect(hash1).not.toBe(hash2);
		});

		test("handles empty string", async () => {
			const hash = await hashSecret("");
			expect(hash.length).toBe(64);
			expect(/^[0-9a-f]+$/.test(hash)).toBe(true);
		});
	});

	describe("validateBearerToken", () => {
		test("parses valid Bearer token", () => {
			const header = "Bearer worker:worker-123:secret-abc";
			const result = validateBearerToken(header);

			expect(result).toEqual({
				workerId: "worker-123",
				secret: "secret-abc",
			});
		});

		test("returns null for null header", () => {
			expect(validateBearerToken(null)).toBe(null);
		});

		test("returns null for invalid format (no Bearer prefix)", () => {
			expect(validateBearerToken("worker:w1:s1")).toBe(null);
		});

		test("returns null for invalid format (no worker prefix)", () => {
			expect(validateBearerToken("Bearer client:c1:s1")).toBe(null);
		});

		test("returns null for missing workerId", () => {
			expect(validateBearerToken("Bearer worker::secret")).toBe(null);
		});

		test("returns null for missing secret", () => {
			expect(validateBearerToken("Bearer worker:w1:")).toBe(null);
		});

		test("returns null for wrong number of parts", () => {
			expect(validateBearerToken("Bearer worker:w1")).toBe(null);
			expect(validateBearerToken("Bearer worker:w1:s1:extra")).toBe(null);
		});

		test("handles workerId with special characters", () => {
			const header = "Bearer worker:worker-id-123_test:secret";
			const result = validateBearerToken(header);

			expect(result).toEqual({
				workerId: "worker-id-123_test",
				secret: "secret",
			});
		});

		test("handles secret with special characters", () => {
			const header = "Bearer worker:w1:abc123-xyz_789";
			const result = validateBearerToken(header);

			expect(result).toEqual({
				workerId: "w1",
				secret: "abc123-xyz_789",
			});
		});
	});

	describe("timingSafeEqual", () => {
		test("returns true for equal strings", () => {
			expect(timingSafeEqual("hello", "hello")).toBe(true);
			expect(timingSafeEqual("", "")).toBe(true);
			expect(timingSafeEqual("abc123", "abc123")).toBe(true);
		});

		test("returns false for different strings of same length", () => {
			expect(timingSafeEqual("hello", "world")).toBe(false);
			expect(timingSafeEqual("abc", "def")).toBe(false);
		});

		test("returns false for strings of different length", () => {
			expect(timingSafeEqual("short", "longer")).toBe(false);
			expect(timingSafeEqual("longer", "short")).toBe(false);
			expect(timingSafeEqual("", "nonempty")).toBe(false);
		});

		test("handles long strings", () => {
			const long1 = "a".repeat(1000);
			const long2 = "a".repeat(1000);
			const long3 = "a".repeat(999) + "b";

			expect(timingSafeEqual(long1, long2)).toBe(true);
			expect(timingSafeEqual(long1, long3)).toBe(false);
		});

		test("handles unicode strings", () => {
			expect(timingSafeEqual("hello 👋", "hello 👋")).toBe(true);
			expect(timingSafeEqual("hello 👋", "hello 👍")).toBe(false);
		});

		test("is constant time for same-length strings", () => {
			// This is a qualitative test - we can't easily measure timing in tests
			// but we verify the function works correctly for edge cases
			const str1 = "a".repeat(100);
			const str2Early = "b" + "a".repeat(99); // differs at position 0
			const str2Late = "a".repeat(99) + "b"; // differs at position 99

			// Both should return false
			expect(timingSafeEqual(str1, str2Early)).toBe(false);
			expect(timingSafeEqual(str1, str2Late)).toBe(false);
		});
	});
});
