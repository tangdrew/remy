# Schedule Execution History and Observability Design

## Executive Summary

This design proposes a comprehensive observability system for scheduled task execution in Remy. The system provides:

1. **Complete execution history** - Track every run with timing, status, and error details
2. **Real-time monitoring** - Live status updates via State Protocol streams
3. **Failure handling** - Configurable retry policies with exponential backoff
4. **User visibility** - Rich UI for viewing history, debugging failures, and managing alerts

**Design Principles Applied** (from system-design skill):
- **Deep modules**: Simple API (`schedule_runs` table + queries), hides retry complexity
- **Information hiding**: Retry logic encapsulated in scheduler, UI only sees results
- **Define errors out of existence**: Failed runs are just "completed with error status" - no special handling needed
- **Pull complexity down**: Retry policy lives in implementation, not exposed to UI

---

## 1. Database Schema Design

### Decision: New `schedule_runs` Table

**Why not use thread metadata?**
- Threads are for conversation state, runs are for execution history (separation of concerns)
- A schedule might fail before creating a thread (cron parsing error, disabled schedule, etc.)
- Run history needs different retention policies than threads
- Clearer data model: Schedule → Runs → Thread (if successful)

### Schema: `schedule_runs`

```sql
CREATE TABLE schedule_runs (
  id TEXT PRIMARY KEY,                    -- ulid for chronological ordering
  schedule_id TEXT NOT NULL,              -- FK to schedules
  thread_id TEXT NULL,                    -- FK to threads (NULL if run failed before thread creation)
  
  -- Timing
  started_at TEXT NOT NULL,               -- ISO 8601 timestamp
  completed_at TEXT NULL,                 -- ISO 8601 timestamp (NULL = still running)
  duration_ms INTEGER NULL,               -- Calculated: completed_at - started_at
  
  -- Status tracking
  status TEXT NOT NULL,                   -- 'running' | 'completed' | 'failed' | 'timed_out'
  
  -- Error handling
  error_type TEXT NULL,                   -- 'cron_parse' | 'thread_creation' | 'agent_error' | 'timeout' | 'retry_exhausted'
  error_message TEXT NULL,                -- Human-readable error message
  error_stack TEXT NULL,                  -- Full stack trace for debugging
  
  -- Retry tracking
  attempt_number INTEGER NOT NULL DEFAULT 1,  -- Which attempt is this? (1 = first try)
  retry_of_run_id TEXT NULL,              -- FK to schedule_runs (NULL for first attempt)
  
  -- Metadata
  triggered_by TEXT NOT NULL DEFAULT 'cron',  -- 'cron' | 'manual' | 'retry'
  scheduled_time TEXT NOT NULL,           -- When this run was supposed to execute (for late detection)
  
  FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE,
  FOREIGN KEY (thread_id) REFERENCES threads(id) ON DELETE SET NULL,
  FOREIGN KEY (retry_of_run_id) REFERENCES schedule_runs(id) ON DELETE SET NULL
);

-- Indexes for common queries
CREATE INDEX idx_schedule_runs_schedule_id ON schedule_runs(schedule_id, started_at DESC);
CREATE INDEX idx_schedule_runs_status ON schedule_runs(status, started_at DESC);
CREATE INDEX idx_schedule_runs_retry ON schedule_runs(retry_of_run_id);
```

**Key Design Choices:**

1. **ULID for IDs** - Chronologically sortable, same as other entities
2. **Nullable thread_id** - Run can fail before thread creation
3. **duration_ms computed** - Denormalized for fast queries (avoid date math in SQL)
4. **scheduled_time separate from started_at** - Detect if scheduler is lagging
5. **retry_of_run_id chain** - Track retry history (run 1 → run 2 → run 3)
6. **Cascade delete on schedule** - History deleted with schedule
7. **SET NULL on thread** - Keep run history even if thread deleted

---

## 2. State Protocol Integration

### Schema Addition: `packages/core/src/state/schema.ts`

```typescript
/**
 * Schedule run state schema
 * Represents an execution of a scheduled task
 */
export const scheduleRunStateSchema = z.object({
  id: z.string(),
  schedule_id: z.string(),
  thread_id: z.string().nullable(),
  
  started_at: z.string(),
  completed_at: z.string().nullable(),
  duration_ms: z.number().nullable(),
  
  status: z.enum(['running', 'completed', 'failed', 'timed_out']),
  
  error_type: z.string().nullable(),
  error_message: z.string().nullable(),
  error_stack: z.string().nullable(),
  
  attempt_number: z.number(),
  retry_of_run_id: z.string().nullable(),
  
  triggered_by: z.enum(['cron', 'manual', 'retry']),
  scheduled_time: z.string(),
})

// Add to stateSchema
export const stateSchema = createStateSchema({
  // ... existing collections
  scheduleRuns: {
    schema: scheduleRunStateSchema,
    type: 'schedule_run',
    primaryKey: 'id',
  },
})

export type ScheduleRunState = z.infer<typeof scheduleRunStateSchema>
```

**Benefits:**
- Web UI automatically syncs run updates in real-time
- No polling needed for "Currently running" badge
- Consistent with rest of Remy's architecture

---

## 3. Retry Policy Design

### Configuration (in `schedules` table)

Add these columns to `schedules` table:

```sql
ALTER TABLE schedules ADD COLUMN retry_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE schedules ADD COLUMN max_retries INTEGER NOT NULL DEFAULT 3;
ALTER TABLE schedules ADD COLUMN retry_delay_ms INTEGER NOT NULL DEFAULT 60000;  -- 1 minute
ALTER TABLE schedules ADD COLUMN retry_backoff_multiplier REAL NOT NULL DEFAULT 2.0;  -- exponential
```

**Example:** 
- First retry: 1 minute delay
- Second retry: 2 minutes delay (1min × 2.0)
- Third retry: 4 minutes delay (2min × 2.0)

### Retry Logic (in Scheduler)

```typescript
interface RetryConfig {
  enabled: boolean
  maxRetries: number
  delayMs: number
  backoffMultiplier: number
}

class Scheduler {
  private async scheduleRetry(
    failedRun: ScheduleRun,
    schedule: Schedule,
    config: RetryConfig
  ): Promise<void> {
    if (!config.enabled) return
    if (failedRun.attempt_number >= config.maxRetries) {
      // Max retries exhausted - mark as permanently failed
      await this.markRunFailed(failedRun.id, {
        error_type: 'retry_exhausted',
        error_message: `Failed after ${config.maxRetries} attempts`,
      })
      return
    }

    // Calculate delay with exponential backoff
    const attemptDelay = config.delayMs * Math.pow(
      config.backoffMultiplier,
      failedRun.attempt_number - 1
    )
    
    // Schedule the retry
    setTimeout(() => {
      this.executeSchedule(schedule, {
        triggered_by: 'retry',
        attempt_number: failedRun.attempt_number + 1,
        retry_of_run_id: failedRun.id,
      }).catch(console.error)
    }, attemptDelay)
  }
}
```

**Design Choices:**

1. **Per-schedule configuration** - Different schedules have different criticality
2. **Exponential backoff** - Avoid thundering herd, give transient failures time to resolve
3. **In-memory scheduling** - setTimeout is simple, sufficient for retry delays
   - Alternative considered: Store next_retry_at in DB and poll → Too complex for this use case
4. **Configurable multiplier** - Linear (1.0), exponential (2.0), or custom

**Error Types That Trigger Retry:**
- ✅ `agent_error` - AI agent failed (API rate limit, timeout, etc.)
- ✅ `timeout` - Thread execution exceeded max time
- ❌ `cron_parse` - Invalid cron expression (permanent failure)
- ❌ `thread_creation` - Database error creating thread (likely systemic issue, not transient)

---

## 4. UI Design

### A. Schedule Detail Page Enhancements

**Location:** `/schedules/:id` (new route)

**Layout:**
```
┌─────────────────────────────────────────────────────┐
│ ← Schedules                                         │
│                                                     │
│ Daily Digest                           [Edit] [⋮]  │
│ 0 9 * * *  •  Enabled                              │
│                                                     │
│ ┌─ Tabs ─────────────────────────────────────────┐ │
│ │ Overview │ Execution History │ Configuration   │ │
│ ├─────────────────────────────────────────────────┤ │
│ │                                                 │ │
│ │  📊 Statistics (Last 30 days)                  │ │
│ │  ┌──────────┬──────────┬──────────┬──────────┐ │ │
│ │  │ Total    │ Success  │ Failed   │ Avg Time │ │ │
│ │  │ 30 runs  │ 28 (93%) │ 2 (7%)   │ 2.3s     │ │ │
│ │  └──────────┴──────────┴──────────┴──────────┘ │ │
│ │                                                 │ │
│ │  🕐 Next Run: Dec 28, 2025 at 9:00 AM UTC      │ │
│ │  🕐 Last Run: Dec 27, 2025 at 9:00 AM UTC      │ │
│ │     → Completed in 2.1s                        │ │
│ │     → View thread →                            │ │
│ │                                                 │ │
│ │  ⚙️ Retry Policy: Enabled (max 3 attempts)     │ │
│ └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

### B. Execution History Tab

**Component:** `<ScheduleExecutionHistory />`

```tsx
interface ScheduleRun {
  id: string
  startedAt: Date
  completedAt: Date | null
  status: 'running' | 'completed' | 'failed' | 'timed_out'
  durationMs: number | null
  errorMessage: string | null
  attemptNumber: number
  threadId: string | null
}

function ScheduleExecutionHistory({ scheduleId }: Props) {
  const runs = useQuery({
    queryKey: ['schedule-runs', scheduleId],
    queryFn: () => db.scheduleRuns
      .where({ schedule_id: scheduleId })
      .orderBy('started_at', 'desc')
      .limit(50)
      .toArray()
  })
  
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Time</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Duration</TableHead>
          <TableHead>Attempt</TableHead>
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {runs.map(run => (
          <TableRow key={run.id}>
            <TableCell>
              <div>{formatDateTime(run.startedAt)}</div>
              {run.status === 'running' && (
                <Badge variant="secondary">Running...</Badge>
              )}
            </TableCell>
            <TableCell>
              <RunStatusBadge status={run.status} />
              {run.errorMessage && (
                <Tooltip content={run.errorMessage}>
                  <AlertCircle className="h-4 w-4 text-destructive" />
                </Tooltip>
              )}
            </TableCell>
            <TableCell>
              {run.durationMs ? `${(run.durationMs / 1000).toFixed(1)}s` : '-'}
            </TableCell>
            <TableCell>
              {run.attemptNumber > 1 && (
                <Badge variant="outline">Retry {run.attemptNumber}</Badge>
              )}
            </TableCell>
            <TableCell>
              {run.threadId && (
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/threads/$threadId" params={{ threadId: run.threadId }}>
                    View Thread →
                  </Link>
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
```

**Features:**
- **Live updates** - Badge changes from "Running..." to "Completed" via State Protocol
- **Error tooltips** - Hover over error icon to see message
- **Retry indicators** - Show which runs are retries
- **Thread links** - Jump to conversation if thread was created

### C. Schedule Card Enhancements

**Update:** `packages/web/src/components/schedules/ScheduleCard.tsx`

Add status indicators to existing card:

```tsx
// Add below the "Last run" section
<div className="flex items-center gap-2">
  <Calendar className="text-muted-foreground h-4 w-4" />
  <div>
    <p className="text-muted-foreground text-xs">Last run</p>
    <p className="font-medium">
      {formatDateTime(schedule.lastRunAt)}
      {lastRunStatus === 'failed' && (
        <Badge variant="destructive" className="ml-2">Failed</Badge>
      )}
      {lastRunStatus === 'running' && (
        <Badge variant="secondary" className="ml-2">Running...</Badge>
      )}
    </p>
  </div>
</div>
```

**New Query:**
```typescript
// Get latest run for this schedule
const latestRun = useQuery({
  queryKey: ['latest-run', schedule.id],
  queryFn: () => db.scheduleRuns
    .where({ schedule_id: schedule.id })
    .orderBy('started_at', 'desc')
    .first()
})
```

### D. Alerts/Notifications Design

**Implementation Options:**

1. **Browser Notifications** (Phase 1 - Simple)
   - Use Web Notifications API when schedule fails
   - Requires user permission
   - Only works when web UI is open
   
2. **In-App Notification Center** (Phase 2 - Better)
   - Bell icon in header with badge count
   - Store notifications in `schedule_alerts` table
   - User can mark as read/dismissed
   
3. **External Integrations** (Phase 3 - Enterprise)
   - Webhook support (POST to URL on failure)
   - Email notifications
   - Slack/Discord webhooks

**Recommended: Start with Phase 1, add Phase 2 in follow-up**

**Phase 1 Implementation:**

```typescript
// In ScheduleCard or global listener
useEffect(() => {
  const unsubscribe = db.scheduleRuns.subscribe({
    where: { status: 'failed' },
    onInsert: (run) => {
      if (Notification.permission === 'granted') {
        new Notification('Schedule Failed', {
          body: `${run.scheduleName} failed: ${run.errorMessage}`,
          icon: '/logo192.png',
          tag: run.id, // Prevent duplicates
        })
      }
    }
  })
  
  return unsubscribe
}, [])
```

---

## 5. Implementation Plan

### Phase 1: Core History Tracking (Minimum Viable)

**Priority: HIGH** - Foundational feature

1. **Database Schema**
   - Add `schedule_runs` table to Drizzle schema
   - Add `scheduleRunStateSchema` to State Protocol
   - Create migration
   
2. **Scheduler Updates**
   - Create run record on schedule trigger
   - Update run status on completion/failure
   - Publish state events via outbox
   
3. **Basic UI**
   - Add "Execution History" tab to schedule detail page
   - Show table of runs (no fancy stats yet)
   - Link to thread if available

**Deliverable:** Users can see execution history for their schedules

---

### Phase 2: Retry Logic (High Value)

**Priority: MEDIUM** - Important for reliability

1. **Schema Updates**
   - Add retry columns to `schedules` table
   - Update schedule form to include retry config
   
2. **Retry Implementation**
   - Implement exponential backoff in Scheduler
   - Track retry chains (retry_of_run_id)
   - Stop after max_retries
   
3. **UI Enhancements**
   - Show retry badges in history
   - Display retry config on schedule detail
   - Add retry toggle to schedule form

**Deliverable:** Schedules automatically retry on transient failures

---

### Phase 3: Statistics & Alerts (Polish)

**Priority: LOW** - Nice to have

1. **Statistics**
   - Aggregate queries (success rate, avg duration)
   - Charts (using Recharts or similar)
   - 7/30/90 day views
   
2. **Browser Notifications**
   - Request permission on first load
   - Show notification on failure
   - Link notification to run detail
   
3. **Health Indicators**
   - Global schedule health dashboard
   - "Failing schedules" widget on home page
   - Badge count of failed runs in last 24h

**Deliverable:** Rich monitoring and alerting experience

---

## 6. API Design

### Database Queries

**File:** `packages/hub/src/db/queries/schedule-runs.ts`

```typescript
export async function createScheduleRun(input: {
  scheduleId: string
  scheduledTime: Date
  triggeredBy?: 'cron' | 'manual' | 'retry'
  attemptNumber?: number
  retryOfRunId?: string | null
}): Promise<ScheduleRun>

export async function updateScheduleRun(
  runId: string, 
  updates: {
    status?: ScheduleRunStatus
    threadId?: string
    completedAt?: Date
    errorType?: string
    errorMessage?: string
    errorStack?: string
  }
): Promise<ScheduleRun | null>

export function getScheduleRuns(
  scheduleId: string,
  options?: {
    limit?: number
    offset?: number
    status?: ScheduleRunStatus
  }
): ScheduleRun[]

export function getScheduleRunById(runId: string): ScheduleRun | null

export function getScheduleRunStats(
  scheduleId: string,
  since: Date
): {
  totalRuns: number
  successfulRuns: number
  failedRuns: number
  averageDurationMs: number
  lastRunStatus: ScheduleRunStatus | null
}

export function deleteOldScheduleRuns(
  beforeDate: Date
): { deleted: number }  // Cleanup job
```

### Scheduler Updates

**File:** `packages/hub/src/scheduler/index.ts`

```typescript
private async processSchedule(schedule: Schedule): Promise<void> {
  // Create run record
  const run = await createScheduleRun({
    scheduleId: schedule.id,
    scheduledTime: new Date(),
    triggeredBy: 'cron',
  })
  
  try {
    // Trigger thread creation (existing logic)
    if (this.onScheduleTrigger) {
      await this.onScheduleTrigger(schedule)
    }
    
    // Mark run as completed
    await updateScheduleRun(run.id, {
      status: 'completed',
      completedAt: new Date(),
    })
    
  } catch (error) {
    // Mark run as failed
    await updateScheduleRun(run.id, {
      status: 'failed',
      errorType: 'agent_error',
      errorMessage: error.message,
      errorStack: error.stack,
      completedAt: new Date(),
    })
    
    // Trigger retry if enabled
    if (schedule.retryEnabled) {
      await this.scheduleRetry(run, schedule, {
        enabled: schedule.retryEnabled,
        maxRetries: schedule.maxRetries,
        delayMs: schedule.retryDelayMs,
        backoffMultiplier: schedule.retryBackoffMultiplier,
      })
    }
  }
}
```

---

## 7. Alternatives Considered

### Alternative 1: Store runs in thread metadata

**Pros:**
- No new table needed
- History tied to thread automatically

**Cons:**
- Can't track failed runs that don't create threads
- Thread deletion loses run history
- Mixing concerns (conversation vs execution)
- Complex queries (JSON parsing in SQL)

**Verdict:** ❌ Rejected - Violates separation of concerns

---

### Alternative 2: Use thread source_id as run identifier

**Pros:**
- Leverages existing relationship

**Cons:**
- Still need run-specific fields (duration, retry count, etc.)
- No place to store schedule-level aggregates
- Can't query "all runs" without joining threads

**Verdict:** ❌ Rejected - Not flexible enough

---

### Alternative 3: External time-series DB (InfluxDB, Prometheus)

**Pros:**
- Optimized for metrics and time-series data
- Great for charts and dashboards
- Retention policies built-in

**Cons:**
- Additional dependency (complexity)
- Data split across two systems
- Overkill for current scale
- Harder to query relationally (run → thread → messages)

**Verdict:** ❌ Rejected - Over-engineered for MVP

---

## 8. Migration Strategy

### Database Migration

```sql
-- Migration: 001_add_schedule_runs.sql

-- Add retry columns to schedules
ALTER TABLE schedules ADD COLUMN retry_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE schedules ADD COLUMN max_retries INTEGER NOT NULL DEFAULT 3;
ALTER TABLE schedules ADD COLUMN retry_delay_ms INTEGER NOT NULL DEFAULT 60000;
ALTER TABLE schedules ADD COLUMN retry_backoff_multiplier REAL NOT NULL DEFAULT 2.0;

-- Create schedule_runs table
CREATE TABLE schedule_runs (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL,
  thread_id TEXT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT NULL,
  duration_ms INTEGER NULL,
  status TEXT NOT NULL,
  error_type TEXT NULL,
  error_message TEXT NULL,
  error_stack TEXT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  retry_of_run_id TEXT NULL,
  triggered_by TEXT NOT NULL DEFAULT 'cron',
  scheduled_time TEXT NOT NULL,
  FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE,
  FOREIGN KEY (thread_id) REFERENCES threads(id) ON DELETE SET NULL,
  FOREIGN KEY (retry_of_run_id) REFERENCES schedule_runs(id) ON DELETE SET NULL
);

CREATE INDEX idx_schedule_runs_schedule_id ON schedule_runs(schedule_id, started_at DESC);
CREATE INDEX idx_schedule_runs_status ON schedule_runs(status, started_at DESC);
CREATE INDEX idx_schedule_runs_retry ON schedule_runs(retry_of_run_id);
```

### Backwards Compatibility

- Existing schedules work without changes (retry_enabled=false by default)
- UI gracefully handles missing run history (shows "No data yet")
- State Protocol consumers can ignore `schedule_run` events if not supported

---

## 9. Testing Strategy

### Unit Tests

```typescript
describe('Scheduler retry logic', () => {
  it('should retry failed runs with exponential backoff', async () => {
    const schedule = createTestSchedule({ 
      retryEnabled: true, 
      maxRetries: 3,
      retryDelayMs: 1000,
      retryBackoffMultiplier: 2.0
    })
    
    // First attempt fails
    const run1 = await scheduler.executeSchedule(schedule)
    expect(run1.status).toBe('failed')
    expect(run1.attemptNumber).toBe(1)
    
    // Wait for retry (1 second)
    await sleep(1500)
    const run2 = await getLatestRun(schedule.id)
    expect(run2.attemptNumber).toBe(2)
    expect(run2.retryOfRunId).toBe(run1.id)
  })
  
  it('should stop retrying after max attempts', async () => {
    // ... test max_retries enforcement
  })
})
```

### Integration Tests

```typescript
describe('Schedule execution history', () => {
  it('should track successful runs', async () => {
    const schedule = await createSchedule({ name: 'Test', cron: '* * * * *' })
    
    // Trigger schedule
    await scheduler.processSchedule(schedule)
    
    // Check run was created
    const runs = await getScheduleRuns(schedule.id)
    expect(runs).toHaveLength(1)
    expect(runs[0].status).toBe('completed')
    expect(runs[0].threadId).toBeDefined()
  })
  
  it('should track failed runs without threads', async () => {
    // ... test error path
  })
})
```

### UI Tests

```typescript
describe('ScheduleExecutionHistory', () => {
  it('should show latest runs in descending order', () => {
    render(<ScheduleExecutionHistory scheduleId="test-123" />)
    
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(3) // Header + 2 runs
    
    // Latest run first
    expect(rows[1]).toHaveTextContent('Dec 27, 2025')
    expect(rows[2]).toHaveTextContent('Dec 26, 2025')
  })
  
  it('should show error tooltips for failed runs', async () => {
    // ... test error display
  })
})
```

---

## 10. Metrics & Success Criteria

### Metrics to Track

1. **Run Success Rate** - % of runs that complete successfully
2. **Average Duration** - Mean execution time per schedule
3. **Retry Rate** - % of runs that needed retries
4. **Time to Detection** - How long until user notices failure
5. **User Engagement** - Do users check history? Configure retries?

### Success Criteria

**Phase 1:** 
- ✅ Users can view execution history for any schedule
- ✅ Failed runs show error messages
- ✅ History persists across browser sessions

**Phase 2:**
- ✅ Transient failures automatically retry
- ✅ Users can configure retry policy per schedule
- ✅ Retry chains are visible in UI

**Phase 3:**
- ✅ Users receive notifications for failures
- ✅ Global health dashboard shows failing schedules
- ✅ Success rate >95% for production schedules

---

## 11. Future Enhancements

### Post-MVP Ideas

1. **Manual Triggering** - "Run Now" button in UI
   - Creates run with `triggered_by='manual'`
   - Useful for testing schedules
   
2. **Run Cancellation** - Stop in-progress runs
   - Add `cancelled` status
   - Send cancel signal to thread/worker
   
3. **Run Comparison** - Diff outputs between runs
   - Compare thread messages
   - Detect regressions in scheduled tasks
   
4. **Conditional Retries** - Only retry certain error types
   - Schema: `retry_on_errors TEXT[]` (JSON array)
   - Smart defaults: retry on timeout, not on auth errors
   
5. **SLA Monitoring** - Alert if run takes >N seconds
   - Schema: `expected_duration_ms INTEGER`
   - Status: `completed_slow` vs `completed`
   
6. **Cost Tracking** - Track token usage per run
   - Helpful for budgeting AI costs
   - Aggregate: "This schedule costs $X/month"

---

## 12. Summary

**What to Build:**

1. ✅ **New `schedule_runs` table** - Track every execution with timing, status, errors
2. ✅ **Retry logic in Scheduler** - Exponential backoff, configurable per schedule
3. ✅ **Execution History UI** - Table view with live updates, error details, thread links
4. ✅ **State Protocol integration** - Real-time sync via `scheduleRuns` collection
5. ✅ **Browser notifications** - Alert on failures (Phase 1)

**What NOT to Build (Yet):**

- ❌ External notification integrations (email, Slack) - Phase 3
- ❌ Advanced analytics/charts - Phase 3  
- ❌ Manual triggering - Future enhancement
- ❌ SLA monitoring - Future enhancement

**Key Decisions:**

| Question | Answer | Reasoning |
|----------|--------|-----------|
| New table or thread metadata? | **New table** (`schedule_runs`) | Separation of concerns, handles pre-thread failures |
| What to track? | Status, timing, errors, retry chain | Covers debugging, monitoring, and user visibility |
| UI location? | **Schedule detail page** with tabs | Deep module: history tied to specific schedule |
| Retry policy? | **Per-schedule config** with exponential backoff | Flexibility, prevents thundering herd |
| Alerts? | **Browser notifications** (Phase 1) | Simple, no external dependencies |

**Next Steps for Implementation:**

1. Create database migration (schema + indexes)
2. Add State Protocol schema for `scheduleRuns`
3. Update Scheduler to create/update run records
4. Build `ScheduleExecutionHistory` component
5. Add retry configuration to schedule form
6. Implement retry logic with backoff
7. Add browser notification on failure

---

## Appendix A: Database Schema Reference

### Complete `schedule_runs` Schema

```typescript
// packages/hub/src/db/drizzle-schema.ts

export const scheduleRuns = sqliteTable(
  'schedule_runs',
  {
    id: text('id').primaryKey(),
    schedule_id: text('schedule_id').notNull(),
    thread_id: text('thread_id'),
    
    started_at: text('started_at').notNull(),
    completed_at: text('completed_at'),
    duration_ms: integer('duration_ms'),
    
    status: text('status').notNull(), // 'running' | 'completed' | 'failed' | 'timed_out'
    
    error_type: text('error_type'),
    error_message: text('error_message'),
    error_stack: text('error_stack'),
    
    attempt_number: integer('attempt_number').notNull().default(1),
    retry_of_run_id: text('retry_of_run_id'),
    
    triggered_by: text('triggered_by').notNull().default('cron'),
    scheduled_time: text('scheduled_time').notNull(),
  },
  (table) => ({
    scheduleIdx: index('idx_schedule_runs_schedule_id').on(
      table.schedule_id,
      table.started_at
    ),
    statusIdx: index('idx_schedule_runs_status').on(
      table.status,
      table.started_at
    ),
    retryIdx: index('idx_schedule_runs_retry').on(table.retry_of_run_id),
  })
)

export type ScheduleRun = typeof scheduleRuns.$inferSelect
export type NewScheduleRun = typeof scheduleRuns.$inferInsert
```

### Updated `schedules` Schema

```typescript
export const schedules = sqliteTable('schedules', {
  // ... existing fields
  
  // Retry configuration
  retry_enabled: integer('retry_enabled', { mode: 'boolean' })
    .default(false)
    .notNull(),
  max_retries: integer('max_retries').default(3).notNull(),
  retry_delay_ms: integer('retry_delay_ms').default(60000).notNull(),
  retry_backoff_multiplier: real('retry_backoff_multiplier').default(2.0).notNull(),
})
```

---

## Appendix B: UI Component Mockups

### Schedule Detail Page - Overview Tab

```
┌─────────────────────────────────────────────────────────────┐
│  Daily Digest                              [Edit] [Delete]  │
│  0 9 * * *  •  Enabled                                      │
├─────────────────────────────────────────────────────────────┤
│  Overview │ Execution History │ Configuration               │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  📊 Statistics (Last 30 days)                               │
│  ┌──────────────┬──────────────┬──────────────┬──────────┐ │
│  │ Total        │ Success      │ Failed       │ Avg Time │ │
│  │ 30 runs      │ 28 (93.3%)   │ 2 (6.7%)     │ 2.3s     │ │
│  └──────────────┴──────────────┴──────────────┴──────────┘ │
│                                                              │
│  [Success Rate Chart - 7 days]                              │
│   100% ┤                                                     │
│    80% ┤ ████████████████████████████████████████████       │
│    60% ┤                                                     │
│     0% └─────────────────────────────────────────────       │
│         Mon  Tue  Wed  Thu  Fri  Sat  Sun                   │
│                                                              │
│  🕐 Next Run: Tomorrow at 9:00 AM UTC                       │
│  🕐 Last Run: Today at 9:00 AM UTC  ✓ Completed in 2.1s    │
│     → View conversation thread                              │
│                                                              │
│  ⚙️ Retry Policy: Enabled (max 3 attempts, exponential)    │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### Execution History Tab

```
┌─────────────────────────────────────────────────────────────┐
│  Overview │ Execution History │ Configuration               │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Showing 50 most recent runs                                │
│                                                              │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ Time              Status    Duration  Attempt  Thread│    │
│  ├─────────────────────────────────────────────────────┤    │
│  │ Dec 27, 9:00 AM   ✓         2.1s      -        →    │    │
│  │ Dec 26, 9:00 AM   ✓         1.8s      -        →    │    │
│  │ Dec 25, 9:00 AM   ✗ ⚠       -         Retry 2  →    │    │
│  │                   API timeout                            │
│  │ Dec 25, 9:01 AM   ✗ ⚠       -         Retry 1  →    │    │
│  │                   API timeout                            │
│  │ Dec 25, 9:00 AM   ✗ ⚠       -         -         -    │    │
│  │                   API rate limit exceeded               │
│  │ Dec 24, 9:00 AM   ✓         2.5s      -        →    │    │
│  │ ...                                                      │
│  └─────────────────────────────────────────────────────┘    │
│                                                              │
│  [Load More]                                                │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

**Legend:**
- ✓ = Completed successfully
- ✗ = Failed
- ⚠ = Warning icon (hover for error details)
- → = Link to thread
- Retry N = Indicates retry attempt number

---

**End of Design Document**
