/**
 * Tests for database instance singleton
 */

import { afterEach, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDb, initDb, isDbInitialized, resetDb } from "./instance";

describe("Database Instance", () => {
	afterEach(() => {
		resetDb();
	});

	describe("getDb", () => {
		test("creates database instance on first call if not initialized", () => {
			const db = getDb();
			expect(db).toBeDefined();
			expect(typeof db.select).toBe("function");
		});

		test("returns same instance on subsequent calls", () => {
			const db1 = getDb();
			const db2 = getDb();
			expect(db1).toBe(db2);
		});

		test("uses DATABASE_URL environment variable", () => {
			const originalUrl = process.env.DATABASE_URL;
			try {
				process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
				resetDb(); // Clear any existing instance
				const db = getDb();
				expect(db).toBeDefined();
			} finally {
				process.env.DATABASE_URL = originalUrl;
			}
		});
	});

	describe("initDb", () => {
		test("sets the database instance", () => {
			const mockDb = drizzle(
				postgres("postgresql://test:test@localhost:5432/test"),
			);
			initDb(mockDb);
			const db = getDb();
			expect(db).toBe(mockDb);
		});

		test("warns when reinitializing", () => {
			const consoleSpy = {
				calls: [] as string[],
			};
			const originalWarn = console.warn;
			console.warn = (msg: string) => {
				consoleSpy.calls.push(msg);
			};

			try {
				const db1 = drizzle(
					postgres("postgresql://test:test@localhost:5432/test1"),
				);
				const db2 = drizzle(
					postgres("postgresql://test:test@localhost:5432/test2"),
				);

				initDb(db1);
				initDb(db2);

				expect(consoleSpy.calls.length).toBe(1);
				expect(consoleSpy.calls[0]).toContain("Database already initialized");
			} finally {
				console.warn = originalWarn;
			}
		});
	});

	describe("resetDb", () => {
		test("clears the database instance", () => {
			const db = getDb();
			expect(isDbInitialized()).toBe(true);

			resetDb();
			expect(isDbInitialized()).toBe(false);

			// Getting db again should create a new instance
			const newDb = getDb();
			expect(newDb).toBeDefined();
			expect(newDb).not.toBe(db);
		});
	});

	describe("isDbInitialized", () => {
		test("returns false when not initialized", () => {
			expect(isDbInitialized()).toBe(false);
		});

		test("returns true after initialization", () => {
			getDb();
			expect(isDbInitialized()).toBe(true);
		});

		test("returns false after reset", () => {
			getDb();
			resetDb();
			expect(isDbInitialized()).toBe(false);
		});
	});
});
