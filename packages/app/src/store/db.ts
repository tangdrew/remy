/**
 * Database Connection for Server-Side Operations
 *
 * Used by Zero API endpoints to execute mutations against the database.
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// Database URL from environment
const DATABASE_URL =
	process.env.DATABASE_URL ||
	"postgresql://postgres:password@localhost:5432/remy";

// Create postgres connection
const client = postgres(DATABASE_URL);

// Create drizzle instance
export const db = drizzle(client);

// Export for use in Zero mutate handler
export function getDb() {
	return db;
}
