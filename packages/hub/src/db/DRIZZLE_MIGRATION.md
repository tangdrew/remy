# Drizzle ORM Database

This directory contains the Drizzle ORM implementation for the hub database.

## Files

### `drizzle-schema.ts`
Complete Drizzle schema definition including:
- All business tables (threads, messages, tool_calls, approvals, workers, schedules, clients, client_subscriptions, session_mappings)
- Outbox table for reliable event publication using the transactional outbox pattern

### `drizzle-client.ts`
Database client factory using Bun's native SQLite (`bun:sqlite`) for better performance and reliability:
- Creates database connections with WAL mode enabled
- Configures foreign key enforcement
- Exports type-safe database instance

### `drizzle-migrate.ts`
Migration utility that creates all tables and indexes:
- Creates all business tables
- Creates outbox table with proper indexes
- Can be run directly: `bun run packages/hub/src/db/drizzle-migrate.ts`

## Outbox Table

The outbox table implements the **transactional outbox pattern** for reliable event publication:

```typescript
export const outbox = sqliteTable('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  stream_name: text('stream_name').notNull(),
  event_json: text('event_json').notNull(),
  txid: text('txid'),
  created_at: text('created_at').notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  published_at: text('published_at'),
}, (table) => ({
  unpublishedIdx: index('idx_outbox_unpublished').on(table.stream_name, table.id),
}));
```

### Usage Pattern

1. **Write Phase**: Business logic writes to business tables + outbox in same transaction
```typescript
db.transaction((tx) => {
  // Insert business data
  tx.insert(threads).values({ ... }).run();
  
  // Insert event to outbox
  tx.insert(outbox).values({
    stream_name: 'state:default',
    event_json: JSON.stringify(event),
    txid: 'tx-123',
  }).run();
});
```

2. **Publish Phase**: Separate publisher process reads unpublished events
```typescript
const unpublished = db
  .select()
  .from(outbox)
  .where(isNull(outbox.published_at))
  .orderBy(asc(outbox.id))
  .limit(100)
  .all();

// Publish to Durable Streams...

// Mark as published
db.update(outbox)
  .set({ published_at: now })
  .where(eq(outbox.id, event.id))
  .run();
```

## Why Bun SQLite?

The implementation uses `bun:sqlite` instead of `better-sqlite3` because:
- Native to Bun runtime (no native module compilation)
- Better performance (up to 2x faster)
- No segfault issues that occur with better-sqlite3 on some Bun versions
- Simpler deployment (no build step needed)

## Testing

Run the test suite:
```bash
bun test packages/hub/src/db/outbox.test.ts
```

All 8 tests should pass, covering:
- Table creation
- Auto-increment ID
- Sequential IDs
- Unpublished event queries
- Transactional outbox pattern
- Transaction rollback
- Published timestamp updates
- Multi-stream support
