# SQLite to Postgres Migration Status

## Completed (Phase 1)

✅ **Core Client Migration**
- `packages/hub/src/db/drizzle-client.ts` - Now uses `postgres` and `drizzle-orm/postgres-js`
- `packages/hub/src/db/index.ts` - Exports unified Postgres client
- `packages/hub/src/db/drizzle-client-pg.ts` - Deleted (merged into main client)
- `packages/hub/src/api/zero.ts` - Updated to use main client

## Remaining Work (Phase 2) - API Migration

The following files use SQLite-specific APIs that don't exist in Postgres:

### Issue: `.run()` method
SQLite Drizzle had a `.run()` method for executing queries without returning results.
Postgres Drizzle doesn't have this - queries return results directly.

**Fix:** Remove `.run()` calls, just await the query:
```typescript
// Before (SQLite)
db.run(sql`CREATE TABLE ...`)

// After (Postgres)
await db.execute(sql`CREATE TABLE ...`)
```

### Issue: `.all()` method
SQLite Drizzle had a `.all()` method to return all results.
Postgres Drizzle returns arrays directly.

**Fix:** Remove `.all()` calls:
```typescript
// Before (SQLite)
const results = db.select().from(table).all()

// After (Postgres)
const results = await db.select().from(table)
```

### Files Requiring Updates (22 files)

#### CLI Package (1 file)
- [ ] `packages/cli/src/commands/compact.ts` - Uses `.all()`

#### Hub Package - Approval (2 files)
- [ ] `packages/hub/src/approval/queries.ts` - Uses `.all()`
- [ ] `packages/hub/src/approval/resolver.test.ts` - Uses `.run()`

#### Hub Package - DB Core (2 files)
- [ ] `packages/hub/src/db/drizzle-migrate.ts` - Uses `.run()` and `.all()`
- [ ] `packages/hub/src/db/outbox.test.ts` - Uses `.run()` and `.all()`

#### Hub Package - Queries (7 files)
- [ ] `packages/hub/src/db/queries/messages.ts`
- [ ] `packages/hub/src/db/queries/schedule-runs.ts`
- [ ] `packages/hub/src/db/queries/schedules.ts`
- [ ] `packages/hub/src/db/queries/settings.ts`
- [ ] `packages/hub/src/db/queries/tasks.ts`
- [ ] `packages/hub/src/db/queries/threads.ts`
- [ ] `packages/hub/src/db/queries/tool-calls.ts`

#### Hub Package - Plugins (1 file)
- [ ] `packages/hub/src/plugins/obsidian-tasks/sync.test.ts`

#### Hub Package - Registry (2 files)
- [ ] `packages/hub/src/registry/clients.ts`
- [ ] `packages/hub/src/registry/workers.ts`

#### Hub Package - Scheduler (3 files)
- [ ] `packages/hub/src/scheduler/functions/compact-streams.ts`
- [ ] `packages/hub/src/scheduler/index.ts`
- [ ] `packages/hub/src/scheduler/sync.ts`

#### Hub Package - Server (1 file)
- [ ] `packages/hub/src/server.ts`

#### Hub Package - Streams (4 files)
- [ ] `packages/hub/src/streams/compaction.ts`
- [ ] `packages/hub/src/streams/publisher.test.ts`
- [ ] `packages/hub/src/streams/publisher.ts`
- [ ] `packages/hub/src/streams/snapshots.ts`

## Verification Command

```bash
bun run typecheck 2>&1 | grep -E "(Property 'run'|Property 'all')"
```

When this returns no results, the migration is complete.

## Recommended Approach

**Option 1: Sequential Module Migration**
Break into logical modules and fix one at a time:
1. DB Core (2 files) - Critical path
2. Queries (7 files) - Used everywhere
3. Streams (4 files) - Related functionality
4. Scheduler (3 files) - Related functionality
5. Registry (2 files)
6. Tests (2 files)
7. CLI (1 file)
8. Server (1 file)

**Option 2: Parallel Swarm**
Create subtasks for each module and assign to workers.
