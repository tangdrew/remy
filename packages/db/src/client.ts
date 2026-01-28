/**
 * Database client factory for Remy
 *
 * Provides a createDb function for consumers to create their own database instances.
 * No singleton — consumers manage their own instance lifecycle.
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

export type AppDatabase = ReturnType<typeof drizzle>;

/**
 * Create a new database instance.
 *
 * @param connectionString - Postgres connection string. Defaults to DATABASE_URL env var.
 */
export function createDb(connectionString?: string): AppDatabase {
	const url =
		connectionString ??
		process.env.DATABASE_URL ??
		"postgresql://postgres:password@localhost:5432/remy";
	const client = postgres(url);
	return drizzle(client);
}
