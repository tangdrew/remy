# Database Instance

This directory contains the database singleton pattern for the app.

## Files

- `instance.ts` - Database singleton with `getDb()`, `initDb()`, `resetDb()`, and `isDbInitialized()`
- `instance.test.ts` - Comprehensive unit tests (9 tests, all passing)

## Usage

```typescript
// In app initialization
import { initDb } from "~/db/instance";
const db = drizzle(client);
initDb(db);

// In query modules
import { getDb } from "~/db/instance";
const db = getDb();

// In tests
import { resetDb } from "~/db/instance";
afterEach(() => {
	resetDb();
});
```

## Differences from Hub

The app's database instance is simpler than the hub's:

- Uses `ReturnType<typeof drizzle>` instead of importing a specific schema
- Auto-creates instance on first `getDb()` call if not initialized
- Compatible with both manual initialization and lazy initialization

## Testing

Run tests with:

```bash
bun test src/db/instance.test.ts
```

All 9 tests passing with 14 assertions.
