# Client Rebootstrap Design (Simplified)

**Date:** 2026-01-06  
**Status:** Draft

---

## Summary

The client needs two things:
1. **410 Gone handling** - When server compacts old events, recover gracefully
2. **Global loading state** - Don't show app in weird state before StreamDB is ready

Everything else (offset persistence, epoch tracking client-side, PersistentStreamDB wrapper) is **not needed** because:
- StreamDB already handles `reset` control messages automatically
- Snapshot events are just regular State Protocol events - StreamDB applies them normally
- Starting from `-1` on page refresh is fine (re-syncs everything)

---

## What StreamDB Already Does

When server publishes a `reset` control message:

```typescript
// Built into @durable-streams/state (stream-db.ts)
case 'reset':
  // Automatically clears all TanStack DB collections
  for (const handler of this.handlers.values()) {
    handler.truncate()
  }
  // Clears internal state
  for (const keys of this.existingKeys.values()) {
    keys.clear()
  }
  this.isUpToDate = false
  break
```

This means:
- Client receives reset message
- All collections cleared automatically
- Subsequent events (snapshot + deltas) rebuild state
- **No code changes needed for reset handling**

---

## 1. 410 Gone Handling

### Problem

If server compacts old events and client tries to resume from a stale offset, server returns `410 Gone`.

### Solution

Add `onError` callback to `createStreamDB`:

```typescript
// packages/web/src/store/db.ts

_db = createStreamDB({
  streamOptions: {
    url: streamUrl,
    contentType: "application/json",
    onError: async (error) => {
      if (error.status === 410) {
        console.warn('[StreamDB] Offset stale (410), restarting from beginning')
        return { offset: '-1' }  // Restart from beginning
      }
      throw error  // Let other errors propagate
    },
  },
  state: stateSchema,
})
```

That's it. ~5 lines of code.

### 410 Response Format (from server)

```json
{
  "error": "Offset is before earliest retained position",
  "code": "OFFSET_TOO_OLD",
  "earliestOffset": "5678",
  "currentEpoch": 2
}
```

Client doesn't need to parse this - just restart from `-1` and let snapshot events rebuild state.

---

## 2. Global Loading State

### Problem

Currently the app renders before StreamDB has finished preloading, which can cause:
- Empty lists that flash before data appears
- React Query/TanStack queries returning undefined
- Confusing UX during initial sync

### Solution

Wrap the app in a loader that waits for `preload()` to complete.

### Implementation

#### A. Update store to expose loading state

```typescript
// packages/web/src/store/db.ts

import { createStreamDB } from "@durable-streams/state"
import { stateSchema } from "@remy/core/state"

let _db: RemyStreamDB | null = null
let _preloadPromise: Promise<void> | null = null
let _status: 'idle' | 'loading' | 'ready' | 'error' = 'idle'
let _error: Error | null = null

// Subscribers for status changes
const listeners = new Set<() => void>()

export function getDB(): RemyStreamDB {
  if (!_db) {
    _status = 'loading'
    notifyListeners()
    
    _db = createStreamDB({
      streamOptions: {
        url: getStreamUrl(),
        contentType: "application/json",
        onError: async (error) => {
          if (error.status === 410) {
            console.warn('[StreamDB] Offset stale (410), restarting from beginning')
            return { offset: '-1' }
          }
          throw error
        },
      },
      state: stateSchema,
    })
  }
  return _db
}

export async function preloadDB(): Promise<void> {
  if (!_preloadPromise) {
    const db = getDB()
    _preloadPromise = db.preload()
      .then(() => {
        _status = 'ready'
        notifyListeners()
      })
      .catch((err) => {
        _status = 'error'
        _error = err
        notifyListeners()
        throw err
      })
  }
  return _preloadPromise
}

export function getStreamStatus() {
  return { status: _status, error: _error }
}

export function subscribeToStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notifyListeners() {
  listeners.forEach(fn => fn())
}
```

#### B. Create StreamDBLoader component

```tsx
// packages/web/src/components/StreamDBLoader.tsx

import { useEffect, useSyncExternalStore } from 'react'
import { preloadDB, getStreamStatus, subscribeToStatus } from '../store/db'

export function StreamDBLoader({ children }: { children: React.ReactNode }) {
  const { status, error } = useSyncExternalStore(
    subscribeToStatus,
    getStreamStatus
  )
  
  useEffect(() => {
    preloadDB().catch(console.error)
  }, [])
  
  if (status === 'idle' || status === 'loading') {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <Spinner className="w-8 h-8 mx-auto mb-4" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }
  
  if (status === 'error') {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">Unable to connect</h2>
          <p className="text-sm text-muted-foreground mb-4">
            {error?.message || 'Failed to load data from server'}
          </p>
          <button 
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-primary text-primary-foreground rounded"
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
  
  // status === 'ready'
  return <>{children}</>
}
```

#### C. Wrap app entry point

```tsx
// packages/web/src/index.tsx (or App.tsx)

import { StreamDBLoader } from './components/StreamDBLoader'

function App() {
  return (
    <StreamDBLoader>
      <Router>
        {/* ... rest of app */}
      </Router>
    </StreamDBLoader>
  )
}
```

---

## TUI Client

Same approach for the TUI:

```typescript
// packages/client/src/store/index.ts

export async function initializeStore(streamUrl: string) {
  const db = createStreamDB({
    streamOptions: {
      url: streamUrl,
      contentType: 'application/json',
      onError: async (error) => {
        if (error.status === 410) {
          console.warn('[StreamDB] Offset stale (410), restarting from beginning')
          return { offset: '-1' }
        }
        throw error
      },
    },
    state: stateSchema,
  })
  
  // Show loading indicator
  console.log('Loading data from server...')
  
  await db.preload()
  
  console.log('Ready')
  return db
}
```

---

## What We're NOT Doing

| Feature | Why Not Needed |
|---------|----------------|
| Offset persistence (localStorage) | Starting from `-1` on refresh is fine |
| Epoch tracking client-side | Server handles via 410 |
| PersistentStreamDB wrapper | Overkill - just need onError + loading state |
| Storage adapters | Not persisting anything |

---

## Implementation Tasks

1. **Add `onError` handler for 410** (~5 lines)
   - `packages/web/src/store/db.ts`
   - `packages/client/src/store/index.ts`

2. **Add loading state to web store** (~30 lines)
   - Export `getStreamStatus()`, `subscribeToStatus()`
   - Track `idle | loading | ready | error`

3. **Create `StreamDBLoader` component** (~50 lines)
   - Show spinner during loading
   - Show error state with reload button
   - Render children when ready

4. **Wrap app in loader** (~3 lines)
   - Update `packages/web/src/index.tsx`

**Total: ~90 lines of code**

---

## Testing

### Manual Test: 410 Recovery

1. Start hub and web client
2. Create some data
3. Trigger compaction: `curl -X POST localhost:4437/admin/compact`
4. Refresh browser
5. Should see brief loading state, then data appears
6. Check console for `[StreamDB] Offset stale (410)` message

### Manual Test: Loading State

1. Add artificial delay to hub (or use slow network throttling)
2. Refresh browser
3. Should see loading spinner until preload completes
4. App should not render in partial/empty state

---

## Future Enhancements (Not Now)

If we later want offset persistence to avoid re-syncing on every page load:

```typescript
// Could add later - not needed now
const savedOffset = localStorage.getItem('streamdb-offset') || '-1'

_db = createStreamDB({
  streamOptions: {
    url: streamUrl,
    offset: savedOffset,  // Resume from saved offset
    onError: async (error) => {
      if (error.status === 410) {
        localStorage.removeItem('streamdb-offset')
        return { offset: '-1' }
      }
      throw error
    },
  },
  state: stateSchema,
})

// Save offset periodically
setInterval(() => {
  if (_db) {
    localStorage.setItem('streamdb-offset', _db.stream.offset)
  }
}, 10000)
```

But this adds complexity and isn't needed if full re-sync is fast enough.
