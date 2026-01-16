/**
 * Drizzle ORM Schema for App
 *
 * Database schema using Drizzle ORM with Postgres.
 * Shared with hub - this is a subset of the full schema needed by the app.
 */

import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Workers table - tracks connected worker instances
 */
export const workers = pgTable("workers", {
	id: text("id").primaryKey(),
	name: text("name"),
	secret_hash: text("secret_hash").notNull(),
	platform: jsonb("platform"),
	capabilities: jsonb("capabilities"),
	tools: jsonb("tools"),
	status: text("status").default("offline").notNull(),
	last_heartbeat: timestamp("last_heartbeat", { mode: "string" }),
	created_at: timestamp("created_at", { mode: "string" })
		.notNull()
		.defaultNow(),
});

// Type exports
export type Worker = typeof workers.$inferSelect;
export type NewWorker = typeof workers.$inferInsert;
