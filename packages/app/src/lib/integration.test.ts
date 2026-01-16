/**
 * Integration tests for database instance and auth utilities
 */

import { afterEach, describe, expect, test } from "bun:test";
import { getDb, resetDb } from "../db/instance";
import { hashSecret, timingSafeEqual, validateBearerToken } from "./auth";

describe("Database + Auth Integration", () => {
	afterEach(() => {
		resetDb();
	});

	test("can hash secrets and use with database", async () => {
		const db = getDb();
		expect(db).toBeDefined();

		const secret = "worker-secret-123";
		const hash = await hashSecret(secret);

		expect(hash).toBeDefined();
		expect(hash.length).toBe(64);
	});

	test("can validate bearer token and hash secret for storage", async () => {
		const workerId = "worker-abc";
		const secret = "my-secret-key";
		const header = `Bearer worker:${workerId}:${secret}`;

		const parsed = validateBearerToken(header);
		expect(parsed).toEqual({ workerId, secret });

		// Hash the secret for storage
		const hash = await hashSecret(secret);
		expect(hash.length).toBe(64);

		// Verify we can hash the same secret again and compare
		const hash2 = await hashSecret(secret);
		expect(timingSafeEqual(hash, hash2)).toBe(true);
	});

	test("worker authentication flow", async () => {
		// Simulate worker registration
		const workerId = "worker-001";
		const workerSecret = "abc123xyz789";
		const secretHash = await hashSecret(workerSecret);

		// Simulate worker request
		const authHeader = `Bearer worker:${workerId}:${workerSecret}`;
		const parsed = validateBearerToken(authHeader);

		expect(parsed).not.toBe(null);
		expect(parsed?.workerId).toBe(workerId);
		expect(parsed?.secret).toBe(workerSecret);

		// Verify secret matches stored hash
		const providedHash = await hashSecret(parsed!.secret);
		expect(timingSafeEqual(providedHash, secretHash)).toBe(true);
	});

	test("rejects invalid worker authentication", async () => {
		const workerId = "worker-001";
		const correctSecret = "correct-secret";
		const wrongSecret = "wrong-secret";

		const correctHash = await hashSecret(correctSecret);
		const wrongHash = await hashSecret(wrongSecret);

		expect(timingSafeEqual(correctHash, wrongHash)).toBe(false);
	});
});
