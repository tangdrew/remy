/**
 * LiveStore Schema for Remy Web Client
 *
 * Local-first database schema for the web client.
 * Syncs with hub via SSE events.
 */

import { Events, makeSchema, Schema, State } from "@livestore/livestore";

// ============================================================================
// EVENTS
// ============================================================================

export const events = {
	// Thread Events
	threadCreated: Events.synced({
		name: "v1.ThreadCreated",
		schema: Schema.Struct({
			id: Schema.String,
			title: Schema.optional(Schema.String),
			status: Schema.String,
			source_type: Schema.String,
			source_id: Schema.optional(Schema.String),
			created_at: Schema.String,
			updated_at: Schema.String,
		}),
	}),

	threadUpdated: Events.synced({
		name: "v1.ThreadUpdated",
		schema: Schema.Struct({
			id: Schema.String,
			title: Schema.optional(Schema.String),
			status: Schema.optional(Schema.String),
			updated_at: Schema.String,
		}),
	}),

	threadDeleted: Events.synced({
		name: "v1.ThreadDeleted",
		schema: Schema.Struct({
			id: Schema.String,
		}),
	}),

	// Message Events
	messageCreated: Events.synced({
		name: "v1.MessageCreated",
		schema: Schema.Struct({
			id: Schema.String,
			thread_id: Schema.String,
			role: Schema.String,
			content: Schema.String,
			created_at: Schema.String,
		}),
	}),

	messageDeleted: Events.synced({
		name: "v1.MessageDeleted",
		schema: Schema.Struct({
			id: Schema.String,
		}),
	}),

	// Worker Events
	workerRegistered: Events.synced({
		name: "v1.WorkerRegistered",
		schema: Schema.Struct({
			id: Schema.String,
			name: Schema.optional(Schema.String),
			tools: Schema.optional(Schema.String), // JSON string
			status: Schema.String,
			last_heartbeat: Schema.optional(Schema.String),
		}),
	}),

	workerUpdated: Events.synced({
		name: "v1.WorkerUpdated",
		schema: Schema.Struct({
			id: Schema.String,
			name: Schema.optional(Schema.String),
			tools: Schema.optional(Schema.String), // JSON string
			status: Schema.optional(Schema.String),
			last_heartbeat: Schema.optional(Schema.String),
		}),
	}),

	workerDeleted: Events.synced({
		name: "v1.WorkerDeleted",
		schema: Schema.Struct({
			id: Schema.String,
		}),
	}),

	// Tool Progress Events (synced but ephemeral in nature)
	toolProgressUpdated: Events.synced({
		name: "v1.ToolProgressUpdated",
		schema: Schema.Struct({
			call_id: Schema.String,
			progress: Schema.String, // Store as string to convert from number
			message: Schema.optional(Schema.String),
		}),
	}),

	toolProgressCleared: Events.synced({
		name: "v1.ToolProgressCleared",
		schema: Schema.Struct({
			call_id: Schema.String,
		}),
	}),
};

// ============================================================================
// STATE (SQLite Tables)
// ============================================================================

export const tables = {
	threads: State.SQLite.table({
		name: "threads",
		columns: {
			id: State.SQLite.text({ primaryKey: true }),
			title: State.SQLite.text({ nullable: true }),
			status: State.SQLite.text({ default: "active" }),
			source_type: State.SQLite.text(),
			source_id: State.SQLite.text({ nullable: true }),
			created_at: State.SQLite.text(),
			updated_at: State.SQLite.text(),
		},
	}),

	messages: State.SQLite.table({
		name: "messages",
		columns: {
			id: State.SQLite.text({ primaryKey: true }),
			thread_id: State.SQLite.text(),
			role: State.SQLite.text(),
			content: State.SQLite.text(),
			created_at: State.SQLite.text(),
		},
	}),

	workers: State.SQLite.table({
		name: "workers",
		columns: {
			id: State.SQLite.text({ primaryKey: true }),
			name: State.SQLite.text({ nullable: true }),
			tools: State.SQLite.text({ nullable: true }), // JSON string
			status: State.SQLite.text({ default: "offline" }),
			last_heartbeat: State.SQLite.text({ nullable: true }),
		},
	}),

	tool_progress: State.SQLite.table({
		name: "tool_progress",
		columns: {
			call_id: State.SQLite.text({ primaryKey: true }),
			progress: State.SQLite.text({ default: "0" }), // Store as text, parse as number
			message: State.SQLite.text({ nullable: true }),
		},
	}),
};

// ============================================================================
// MATERIALIZERS
// ============================================================================

const materializers = State.SQLite.materializers(events, {
	// Thread Materializers
	"v1.ThreadCreated": (payload) =>
		tables.threads.insert(payload).onConflict("id", "replace"),
	"v1.ThreadUpdated": ({ id, ...updates }) =>
		tables.threads.update(updates).where({ id }),
	"v1.ThreadDeleted": ({ id }) => tables.threads.delete().where({ id }),

	// Message Materializers
	"v1.MessageCreated": (payload) =>
		tables.messages.insert(payload).onConflict("id", "replace"),
	"v1.MessageDeleted": ({ id }) => tables.messages.delete().where({ id }),

	// Worker Materializers
	"v1.WorkerRegistered": (payload) =>
		tables.workers.insert(payload).onConflict("id", "replace"),
	"v1.WorkerUpdated": ({ id, ...updates }) =>
		tables.workers.update(updates).where({ id }),
	"v1.WorkerDeleted": ({ id }) => tables.workers.delete().where({ id }),

	// Tool Progress Materializers (ephemeral)
	"v1.ToolProgressUpdated": (payload) =>
		tables.tool_progress.insert(payload).onConflict("call_id", "replace"),
	"v1.ToolProgressCleared": ({ call_id }) =>
		tables.tool_progress.delete().where({ call_id }),
});

// ============================================================================
// SCHEMA EXPORT
// ============================================================================

const state = State.SQLite.makeState({ tables, materializers });

export const schema = makeSchema({ events, state });

// Export types for use in queries
export type WebSchema = typeof schema;
export type WebEvents = typeof events;
export type WebTables = typeof tables;
