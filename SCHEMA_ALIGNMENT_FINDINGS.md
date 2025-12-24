# LiveStore Schema Alignment Findings

**Date:** 2025-12-24
**Task:** bd-qpgahh-mjjm5xve3zb
**Agent:** schema-verifier

## Executive Summary

The hub schema is complete and authoritative. The TUI client correctly imports from hub. **The web client has an incomplete schema copy that will cause sync failures.**

## Detailed Analysis

### Hub Schema ✅ AUTHORITATIVE

**File:** `packages/hub/src/db/schema.ts`
**Status:** Complete and properly structured
**Exports:** Via `@remy/hub/db` from `packages/hub/src/db/client.ts`

**Event Types (all use `Events.synced()`):**

- ✅ Thread events: created, updated, deleted
- ✅ Message events: created, deleted
- ✅ Tool Call events: created, updated, deleted
- ✅ Approval events: created, updated, deleted
- ✅ Worker events: registered, updated, deleted
- ✅ Schedule events: created, updated, deleted
- ✅ Client events: registered, deleted
- ✅ Client Subscription events: created, deleted
- ✅ Session Mapping events: linked, unlinked (DEPRECATED, kept for compatibility)

**Tables:** All events have corresponding SQLite tables and materializers with proper conflict handling (`.onConflict('id', 'replace')`).

### TUI Client ✅ CORRECT PATTERN

**Files:**

- `packages/client/src/hooks/useLiveStore.ts`
- `packages/client/src/hooks/useConnection.ts`

**Pattern:** Imports directly from hub

```typescript
import { tables } from "@remy/hub/db";
import { events } from "@remy/hub/db";
```

**Why this is correct:**

- Single source of truth
- No schema drift
- Automatic updates when hub schema changes
- Type-safe

### Web Client ❌ INCOMPLETE SCHEMA COPY

**File:** `packages/web/src/store/schema.ts`
**Status:** Missing critical entity types

**Has:**

- ✅ Thread events (created, updated, deleted)
- ✅ Message events (created, deleted)
- ✅ Tool Call events (created, updated, deleted)
- ✅ Approval events (created, updated, deleted)
- ✅ Worker events (registered, updated, deleted)

**Missing:**

- ❌ Schedule events (created, updated, deleted)
- ❌ Client events (registered, deleted)
- ❌ Client Subscription events (created, deleted)
- ❌ Session Mapping events (linked, unlinked)

**Impact:**

1. **Sync will fail** when hub emits schedule/client/subscription events
2. **Data inconsistency** - Web client can't display schedules or client status
3. **Future maintenance burden** - Schema changes must be manually synced
4. **Type drift risk** - Web and hub schemas can diverge

## Root Cause

The web client was created with a subset schema before the pattern of importing from hub was established. The TUI client was built later with the correct import pattern.

## Recommended Solution

### Option 1: Import from Hub (RECOMMENDED)

**Change `packages/web/src/store/schema.ts` to:**

```typescript
/**
 * LiveStore Schema for Remy Web Client
 *
 * Imports authoritative schema from hub to ensure sync compatibility.
 */

// Import everything from hub
export { events, tables, schema } from "@remy/hub/db";

// Export types
export type WebSchema = typeof import("@remy/hub/db").schema;
export type WebEvents = typeof import("@remy/hub/db").events;
export type WebTables = typeof import("@remy/hub/db").tables;
```

**Pros:**

- Single source of truth
- Impossible for schemas to drift
- Automatic updates
- Smaller codebase

**Cons:**

- Web client must handle all entity types (but this is already required for sync)

### Option 2: Complete the Web Schema Copy

Add the missing events/tables to match hub exactly:

- scheduleCreated, scheduleUpdated, scheduleDeleted
- clientRegistered, clientDeleted
- clientSubscriptionCreated, clientSubscriptionDeleted
- sessionLinked, sessionUnlinked

**Pros:**

- Web schema stays independent
- Could customize web-specific behavior

**Cons:**

- Duplicate code (220+ lines)
- Manual sync required on every hub schema change
- High risk of future drift
- More maintenance burden

## Verification Checklist

For sync to work correctly:

- [x] Hub schema uses `Events.synced()` for all events
- [x] Hub schema exports via `@remy/hub/db`
- [x] TUI client imports from `@remy/hub/db`
- [ ] Web client either imports from hub OR has complete schema
- [x] All tables have `onConflict` handling for event replay safety
- [x] All event names are versioned (v1.\*)

## Impact on Other Workers

This finding affects:

- **bd-qpgahh-mjjm5xucy77** (Enable LiveStore sync in web) - Must use complete schema
- **bd-qpgahh-mjjm5xui3is** (Enable LiveStore sync in TUI) - Already correct ✅
- Any future client implementations

## Next Steps

1. ✅ Document findings (this file)
2. ✅ Ensure hub schema is optimally exported
3. ⏳ Notify coordinator of web schema issue
4. ⏳ Recommend web client worker use Option 1 (import from hub)
5. ⏳ Update web schema (assigned to bd-qpgahh-mjjm5xucy77 worker)

## Files Analyzed

- ✅ `packages/hub/src/db/schema.ts` - Hub authoritative schema
- ✅ `packages/hub/src/db/client.ts` - Hub exports
- ✅ `packages/web/src/store/schema.ts` - Web schema (incomplete)
- ✅ `packages/client/src/hooks/useLiveStore.ts` - TUI usage
- ✅ `packages/client/src/hooks/useConnection.ts` - TUI usage
- ✅ `packages/client/src/store/livestore.ts` - TUI adapter config

## Conclusion

**Hub schema is authoritative and ready for import.**

The TUI client demonstrates the correct pattern. The web client must either:

1. Switch to importing from hub (recommended), OR
2. Add the 4 missing entity types to its schema copy

Without this fix, web client sync will fail when the hub emits schedule, client, or subscription events.
