# Drizzle Migration - Phase 2

This directory contains the new Drizzle ORM implementation for the hub database, which will eventually replace the LiveStore-based schema.

## Files Created

### `drizzle-schema.ts`
Complete Drizzle schema definition including:
- All existing LiveStore tables (threads, messages, tool_calls, approvals, workers, schedules, clients, client_subscriptions, session_mappings)
- **NEW: outbox table** for reliable event publication using the transactional outbox pattern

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

### `outbox.test.ts`
Comprehensive test suite for the outbox table:
- Schema validation
- Auto-increment ID generation
- Unpublished event queries
- Transactional outbox pattern
- Transaction rollback behavior
- Multi-stream support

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
  // Index for efficient queries: "get unpublished events for stream X"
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
- ✓ Table creation
- ✓ Auto-increment ID
- ✓ Sequential IDs
- ✓ Unpublished event queries
- ✓ Transactional outbox pattern
- ✓ Transaction rollback
- ✓ Published timestamp updates
- ✓ Multi-stream support

## Next Steps

This is **Phase 2** of the migration plan. The next phases will:

1. **Phase 3**: Create shared state schema in `@remy/core`
2. **Phase 4**: Implement outbox publisher service
3. **Phase 5**: Migrate web and TUI clients to use Durable Streams
4. **Phase 6**: Remove LiveStore dependencies
5. **Phase 7**: Final cleanup and testing

## Integration

The new Drizzle schema is exported alongside the existing LiveStore schema in `index.ts`:

```typescript
// Drizzle schema (new, for migration)
export * from './drizzle-schema.ts'
export { createDrizzleDatabase } from './drizzle-client.ts'
export type { HubDatabase } from './drizzle-client.ts'

// LiveStore schema (current, will be deprecated)
export { events, schema, tables } from './schema.ts'
```

This allows gradual migration without breaking existing code.
