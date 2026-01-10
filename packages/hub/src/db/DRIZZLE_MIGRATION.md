# Drizzle ORM Database

This directory contains the Drizzle ORM implementation for the hub database.

## Architecture (Post Zero Sync Migration)

As of 2026-01-09, the database layer uses:
- **Postgres** as the primary database
- **Drizzle ORM** for type-safe queries
- **Zero Sync** for real-time client synchronization via `zero-cache`

The legacy SQLite/outbox/durable-streams architecture has been fully removed.

## Files

### `drizzle-schema.ts`
Complete Drizzle schema definition for Postgres including:
- Business tables: threads, messages, message_parts, tool_calls, approvals
- Infrastructure tables: workers, schedules, schedule_runs, clients, tasks
- Support tables: client_subscriptions, session_mappings, settings

### `drizzle-client.ts`
Database client factory for Postgres:
- Creates async database connections via `postgres` driver
- Exports type-safe Drizzle database instance
- Supports both direct connections and connection pooling

### Queries

Query modules in `queries/` directory:
- `threads.ts` - Thread CRUD operations
- `messages.ts` - Message management
- `message-parts.ts` - Message parts (streaming content)
- `tool-calls.ts` - Tool call tracking
- `tasks.ts` - Task management
- `schedules.ts` - Schedule CRUD

## Zero Sync Integration

The database integrates with Zero Sync for real-time updates:

1. **Postgres** serves as the source of truth
2. **zero-cache** replicates via Postgres logical replication
3. **Web/TUI clients** connect to zero-cache via WebSocket
4. **Workers** use HTTP polling (no sync needed)

Schema files for Zero:
- `zero-schema.generated.ts` - Generated Zero client schema
- `zero-queries.ts` - Query definitions for Zero sync

## Running Migrations

```bash
# Generate migrations from schema changes
bun run db:generate

# Apply migrations to database
bun run db:migrate

# Push schema directly (dev only)
bun run db:push

# Open Drizzle Studio
bun run db:studio
```
