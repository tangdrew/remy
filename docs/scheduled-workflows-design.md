# Scheduled Workflows Feature Design

**Status:** Draft - Pending Approval  
**Date:** 2025-12-28  
**Epic:** bd-qpgahh-mjp9fzx93yv

---

## Executive Summary

This document proposes a complete design for scheduled workflows in Remy. The feature enables users to create recurring or one-time automated tasks that run as their own threads, such as:

> "Every day at midnight, read my Obsidian vault, find changes from the last 24 hours, and create a summary in my daily note."

### Current State

The scheduler infrastructure is **90% complete but 100% non-functional**:
- Core `Scheduler` class exists with cron parsing
- Database schema and REST API endpoints work
- Web UI for creating/editing schedules exists
- **BUT**: Scheduler is never instantiated or started
- **BUT**: `onScheduleTrigger` callback has no implementation
- **Result**: Schedules update metadata but never run the agent

### Proposed Solution

1. **Wire up the scheduler** - Integrate into hub server lifecycle
2. **Implement execution flow** - Schedule → Thread → Agent → Tools
3. **Add one-time schedules** - Support "run once at X time" not just cron
4. **Add timezone support** - Per-schedule timezone configuration
5. **Add execution history** - Track runs, failures, retries
6. **Enhance UI** - Timezone selector, execution history, retry config

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Schema Changes](#2-schema-changes)
3. [Execution Flow](#3-execution-flow)
4. [One-Time Schedules](#4-one-time-schedules)
5. [Timezone Support](#5-timezone-support)
6. [Execution History & Observability](#6-execution-history--observability)
7. [Approval Policy for Scheduled Runs](#7-approval-policy-for-scheduled-runs)
8. [Implementation Plan](#8-implementation-plan)
9. [Open Questions](#9-open-questions)

---

## 1. Architecture Overview

### Current Components

```
┌─────────────────────────────────────────────────────────────┐
│                         Hub Server                          │
├─────────────────────────────────────────────────────────────┤
│  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌──────────┐ │
│  │  Agent    │  │  Streams  │  │  Approval │  │ Scheduler│ │
│  │  Loop     │  │  Manager  │  │  Manager  │  │ (exists) │ │
│  └─────┬─────┘  └─────┬─────┘  └─────┬─────┘  └────┬─────┘ │
│        │              │              │              │       │
│        │              │              │        NOT WIRED UP  │
│        ▼              ▼              ▼              ▼       │
│  ┌─────────────────────────────────────────────────────────┐│
│  │                    Database (SQLite)                    ││
│  │  threads | messages | tool_calls | schedules | workers  ││
│  └─────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────┘
```

### Proposed Components

```
┌─────────────────────────────────────────────────────────────┐
│                         Hub Server                          │
├─────────────────────────────────────────────────────────────┤
│  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌──────────┐ │
│  │  Agent    │  │  Streams  │  │  Approval │  │ Scheduler│ │
│  │  Loop     │  │  Manager  │  │  Manager  │  │          │ │
│  └─────┬─────┘  └─────┬─────┘  └─────┬─────┘  └────┬─────┘ │
│        ▲              │              ▲              │       │
│        │              │              │              │       │
│        │    ┌─────────┴──────────────┴──────────────┘       │
│        │    │                                               │
│        │    ▼                                               │
│  ┌─────┴────────────────┐  ┌─────────────────────────────┐ │
│  │  Schedule Executor   │  │  Schedule Approval Policy   │ │
│  │  (NEW)               │  │  (NEW)                      │ │
│  └──────────────────────┘  └─────────────────────────────┘ │
│                                                             │
│  ┌─────────────────────────────────────────────────────────┐│
│  │                    Database (SQLite)                    ││
│  │  + schedule_runs (NEW)  + retry columns (NEW)           ││
│  └─────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Schema Changes

### 2.1 Schedule Type (Discriminated Union)

**Current:**
```typescript
interface Schedule {
  cron: string  // Always required
}
```

**Proposed:**
```typescript
interface ScheduleBase {
  id: string
  name: string
  enabled: boolean
  prompt: string
  threadTitleTemplate: string | null
  allowedTools: string[]
  timezone: string        // NEW: IANA timezone (default: 'UTC')
  nextRunAt: Date | null
  lastRunAt: Date | null
  createdAt: Date
}

interface RecurringSchedule extends ScheduleBase {
  type: 'recurring'
  cron: string
}

interface OneTimeSchedule extends ScheduleBase {
  type: 'once'
  runAt: Date
}

type Schedule = RecurringSchedule | OneTimeSchedule
```

**Benefits:**
- Type-safe at compile time
- No invalid states (can't have both `cron` and `runAt`)
- Clear semantics: `type` field determines behavior

### 2.2 Database Migration

```sql
-- Add schedule type support
ALTER TABLE schedules ADD COLUMN type TEXT NOT NULL DEFAULT 'recurring';
ALTER TABLE schedules ADD COLUMN run_at TEXT;
ALTER TABLE schedules ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC';

-- Add retry configuration
ALTER TABLE schedules ADD COLUMN retry_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE schedules ADD COLUMN max_retries INTEGER NOT NULL DEFAULT 3;
ALTER TABLE schedules ADD COLUMN retry_delay_ms INTEGER NOT NULL DEFAULT 60000;
ALTER TABLE schedules ADD COLUMN retry_backoff_multiplier REAL NOT NULL DEFAULT 2.0;

-- Make cron nullable (only required for recurring)
-- Note: SQLite doesn't support ALTER COLUMN, so this needs table recreation

-- Create schedule_runs table
CREATE TABLE schedule_runs (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL,
  thread_id TEXT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT NULL,
  duration_ms INTEGER NULL,
  status TEXT NOT NULL,  -- 'running' | 'completed' | 'failed' | 'timed_out'
  error_type TEXT NULL,
  error_message TEXT NULL,
  error_stack TEXT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  retry_of_run_id TEXT NULL,
  triggered_by TEXT NOT NULL DEFAULT 'cron',
  scheduled_time TEXT NOT NULL,
  FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE
);

CREATE INDEX idx_schedule_runs_schedule_id ON schedule_runs(schedule_id, started_at DESC);
CREATE INDEX idx_schedule_runs_status ON schedule_runs(status, started_at DESC);
```

---

## 3. Execution Flow

### 3.1 Flow Diagram

```
┌─────────────┐
│ Scheduler   │
│ Tick Loop   │
└──────┬──────┘
       │ Every 60s
       ▼
┌─────────────────────────────────┐
│ Query: enabled=true AND         │
│        next_run_at <= now       │
└──────────────┬──────────────────┘
               │
               ▼ For each due schedule
┌─────────────────────────────────┐
│ Create schedule_run record      │
│ status='running'                │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│ Create Thread                   │
│ sourceType='schedule'           │
│ sourceId=schedule.id            │
│ title=expandTemplate(template)  │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│ Create User Message             │
│ content=schedule.prompt         │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│ Filter Tools                    │
│ If allowedTools set:            │
│   Only include listed tools     │
│ Else: All worker tools          │
└──────────────┬──────────────────┘
               │
               ▼
┌─────────────────────────────────┐
│ Run Agent Conversation          │
│ clientId='schedule:{id}'        │
│ approvalPolicy=AUTO_APPROVE     │
└──────────────┬──────────────────┘
               │
        ┌──────┴──────┐
        ▼             ▼
   ┌─────────┐   ┌─────────┐
   │ Success │   │ Failure │
   └────┬────┘   └────┬────┘
        │             │
        ▼             ▼
┌─────────────┐  ┌─────────────┐
│ Update run  │  │ Update run  │
│ status=     │  │ status=     │
│ 'completed' │  │ 'failed'    │
└──────┬──────┘  └──────┬──────┘
       │                │
       ▼                ▼
┌─────────────┐  ┌─────────────────┐
│ Update      │  │ If retry_enabled│
│ next_run_at │  │ Schedule retry  │
│ last_run_at │  │ with backoff    │
└─────────────┘  └─────────────────┘
```

### 3.2 Schedule Executor (New Component)

**File:** `packages/hub/src/scheduler/executor.ts`

```typescript
interface ScheduleExecutorOptions {
  db: HubDatabase
  streamManager: StreamManager
  agentConfig: ReturnType<typeof createHubAgent>
  workerTools: Record<string, Tool>
}

export class ScheduleExecutor {
  async executeSchedule(schedule: Schedule, options?: {
    triggeredBy?: 'cron' | 'manual' | 'retry'
    attemptNumber?: number
    retryOfRunId?: string
  }): Promise<ScheduleRun> {
    // 1. Create run record
    const run = await createScheduleRun({
      scheduleId: schedule.id,
      scheduledTime: new Date(),
      triggeredBy: options?.triggeredBy ?? 'cron',
      attemptNumber: options?.attemptNumber ?? 1,
      retryOfRunId: options?.retryOfRunId,
    })

    try {
      // 2. Create thread
      const { title, prompt } = createThreadFromSchedule(schedule)
      const thread = await createThread({
        sourceType: 'schedule',
        sourceId: schedule.id,
        title,
      })

      // 3. Update run with thread ID
      await updateScheduleRun(run.id, { threadId: thread.id })

      // 4. Create initial message
      const message = await createMessage({
        threadId: thread.id,
        role: 'user',
        content: prompt,
      })

      // 5. Filter tools if specified
      const tools = schedule.allowedTools.length > 0
        ? this.filterTools(this.workerTools, schedule.allowedTools)
        : this.workerTools

      // 6. Run agent with auto-approve policy
      const result = await runAgentConversation(
        this.agentConfig,
        [{ role: 'user', content: prompt }],
        { 
          threadId: thread.id, 
          clientId: `schedule:${schedule.id}` 
        },
        this.streamManager,
        tools
      )

      // 7. Mark completed
      await updateScheduleRun(run.id, {
        status: 'completed',
        completedAt: new Date(),
      })

      return run
    } catch (error) {
      // Mark failed
      await updateScheduleRun(run.id, {
        status: 'failed',
        errorType: 'agent_error',
        errorMessage: error.message,
        errorStack: error.stack,
        completedAt: new Date(),
      })

      // Schedule retry if enabled
      if (schedule.retryEnabled) {
        await this.scheduleRetry(run, schedule)
      }

      throw error
    }
  }
}
```

### 3.3 Wiring into Server

**File:** `packages/hub/src/server.ts`

```typescript
// After line 139 (after agent config creation)
import { Scheduler, createThreadFromSchedule } from './scheduler'
import { ScheduleExecutor } from './scheduler/executor'

// Create executor
const scheduleExecutor = new ScheduleExecutor({
  db,
  streamManager: streams,
  agentConfig,
  workerTools,
})

// Create scheduler with trigger callback
const scheduler = new Scheduler(db, {
  tickInterval: 60_000,
  onScheduleTrigger: async (schedule) => {
    await scheduleExecutor.executeSchedule(schedule)
  }
})

// Start scheduler
scheduler.start()
log('Scheduler started')

// In stop() function:
async stop() {
  log('Stopping server...')
  scheduler.stop()  // ADD THIS
  clearInterval(heartbeatCheckInterval)
  server.stop()
}
```

---

## 4. One-Time Schedules

### 4.1 Behavior

| Event | Recurring Schedule | One-Time Schedule |
|-------|-------------------|-------------------|
| After creation | `nextRunAt = getNextRunTime(cron)` | `nextRunAt = runAt` |
| After execution | Calculate next run from cron | `enabled = false`, `nextRunAt = null` |
| Re-enable | Resumes cron schedule | No effect (already executed) |

### 4.2 Auto-Disable Logic

```typescript
if (schedule.type === 'once') {
  // After execution, disable permanently
  await updateSchedule(schedule.id, {
    enabled: false,
    nextRunAt: null,
    lastRunAt: now,
  })
} else {
  // Recurring: calculate next run
  const nextRunAt = getNextRunTime(schedule.cron, now)
  await updateSchedule(schedule.id, {
    nextRunAt,
    lastRunAt: now,
  })
}
```

### 4.3 UI Changes

```tsx
// ScheduleForm.tsx - Add type selector
<div>
  <Label>Schedule Type</Label>
  <div className="flex gap-2 mt-2">
    <Button
      variant={type === 'recurring' ? 'default' : 'outline'}
      onClick={() => setType('recurring')}
      disabled={!!schedule} // Can't change after creation
    >
      Recurring (Cron)
    </Button>
    <Button
      variant={type === 'once' ? 'default' : 'outline'}
      onClick={() => setType('once')}
      disabled={!!schedule}
    >
      One-Time
    </Button>
  </div>
</div>

{type === 'recurring' ? (
  <CronExpressionHelper value={cron} onChange={setCron} />
) : (
  <Input
    type="datetime-local"
    value={runAt}
    onChange={(e) => setRunAt(new Date(e.target.value))}
    min={new Date().toISOString().slice(0, 16)}
  />
)}
```

---

## 5. Timezone Support

### 5.1 Design

- Add `timezone` field to Schedule schema (IANA timezone string)
- Default to 'UTC' for backwards compatibility
- `cron-parser` already supports `tz` option - no new library needed
- Add `date-fns-tz` (~10KB) for template variable formatting

### 5.2 Schema Addition

```typescript
interface Schedule {
  timezone: string  // IANA timezone, e.g., 'America/New_York'
}
```

### 5.3 Cron Parsing Update

```typescript
// packages/hub/src/scheduler/cron.ts
export function getNextRunTime(cronExpr: string, after?: Date, timezone?: string): Date {
  const interval = CronExpressionParser.parse(cronExpr, {
    currentDate: after || new Date(),
    tz: timezone || 'UTC',  // Use schedule's timezone
  })
  return interval.next().toDate()
}
```

### 5.4 Template Variable Expansion

**Current variables:**
- `{{date}}` - YYYY-MM-DD
- `{{datetime}}` - ISO 8601
- `{{time}}` - HH:MM:SS
- `{{schedule_name}}` - Schedule name

**Proposed additions:**
- `{{day_of_week}}` - Monday, Tuesday, etc.
- `{{month}}` - January, February, etc.
- `{{year}}` - 2025
- `{{timezone}}` - Schedule's timezone
- `{{local_date}}` - Date in schedule's timezone
- `{{local_time}}` - Time in schedule's timezone

### 5.5 UI Timezone Selector

```tsx
// Searchable combobox with all IANA timezones
<TimezoneSelect
  value={timezone}
  onChange={setTimezone}
  grouped={true}  // Group by region (America, Europe, etc.)
  showOffset={true}  // Show UTC offset
/>
```

---

## 6. Execution History & Observability

### 6.1 `schedule_runs` Table

Tracks every execution attempt:

| Column | Type | Description |
|--------|------|-------------|
| `id` | TEXT | ULID for chronological ordering |
| `schedule_id` | TEXT | FK to schedules |
| `thread_id` | TEXT | FK to threads (nullable if failed before thread creation) |
| `started_at` | TEXT | ISO timestamp |
| `completed_at` | TEXT | ISO timestamp (null if still running) |
| `duration_ms` | INTEGER | Execution duration |
| `status` | TEXT | 'running' \| 'completed' \| 'failed' \| 'timed_out' |
| `error_type` | TEXT | Category of error |
| `error_message` | TEXT | Human-readable error |
| `error_stack` | TEXT | Stack trace for debugging |
| `attempt_number` | INTEGER | Which retry attempt (1 = first) |
| `retry_of_run_id` | TEXT | FK to previous failed run |
| `triggered_by` | TEXT | 'cron' \| 'manual' \| 'retry' |

### 6.2 Retry Policy

**Per-schedule configuration:**
```typescript
interface RetryConfig {
  retryEnabled: boolean      // Default: false
  maxRetries: number         // Default: 3
  retryDelayMs: number       // Default: 60000 (1 minute)
  retryBackoffMultiplier: number  // Default: 2.0
}
```

**Exponential backoff:**
- First retry: 1 minute
- Second retry: 2 minutes (1min × 2.0)
- Third retry: 4 minutes (2min × 2.0)

### 6.3 UI Components

**Schedule Detail Page:**
```
┌─────────────────────────────────────────┐
│ Daily Digest              [Edit] [...]  │
│ 0 9 * * * • America/New_York • Enabled  │
├─────────────────────────────────────────┤
│ Overview │ Execution History │ Config   │
├─────────────────────────────────────────┤
│                                         │
│ 📊 Last 30 days                         │
│ ┌──────┬──────┬──────┬──────┐          │
│ │ 30   │ 28   │ 2    │ 2.3s │          │
│ │ runs │ ok   │ fail │ avg  │          │
│ └──────┴──────┴──────┴──────┘          │
│                                         │
│ Next: Tomorrow 9:00 AM EST              │
│ Last: Today 9:00 AM EST ✓ 2.1s          │
│       → View thread                     │
│                                         │
└─────────────────────────────────────────┘
```

**Execution History Table:**
- Time, Status, Duration, Attempt, Thread link
- Error tooltips on hover
- Retry badges for subsequent attempts
- Live status updates via State Protocol

---

## 7. Approval Policy for Scheduled Runs

### 7.1 Problem

Scheduled runs are autonomous - no user is present to approve tool calls. Options:

1. **Auto-approve all** - Risky but simple
2. **Fail if approval needed** - Safe but limiting
3. **Queue for approval with timeout** - Complex, may delay execution
4. **Pre-approve via allowedTools** - Best balance

### 7.2 Recommended: Pre-Approved Tools

Tools listed in `schedule.allowedTools` are pre-approved for that schedule. Any tool NOT in the list:
- If `allowedTools` is empty: All tools available, auto-approve all
- If `allowedTools` is set: Only listed tools available (already filtered)

This means:
- User explicitly opts into which tools a schedule can use
- No runtime approval flow needed
- Safe defaults (empty = trust all available tools)

### 7.3 Implementation

```typescript
// ScheduleApprovalPolicy.ts
export class ScheduleApprovalPolicy {
  shouldAutoApprove(toolName: string, schedule: Schedule): boolean {
    // If no tool restrictions, auto-approve
    if (schedule.allowedTools.length === 0) {
      return true
    }
    // Only approve if in allowed list
    return schedule.allowedTools.includes(toolName)
  }
}
```

---

## 8. Implementation Plan

### Phase 1: Core Execution (Critical Path)
**Effort: 1-2 days**

1. Wire scheduler into `server.ts`
   - Instantiate Scheduler with `onScheduleTrigger` callback
   - Add `scheduler.start()` and `scheduler.stop()` to lifecycle

2. Implement `ScheduleExecutor`
   - Create thread with `sourceType='schedule'`
   - Create initial message from prompt
   - Run agent conversation
   - Update schedule metadata

3. Handle `clientId` for scheduled runs
   - Use `schedule:{id}` as synthetic client ID
   - Events still publish to state stream

4. Initialize schedules database in dev.ts
   - Add `setSchedulesDatabase(db)` call

### Phase 2: One-Time Schedules
**Effort: 0.5-1 day**

1. Add `type` and `run_at` columns to schema
2. Update Zod schemas with discriminated union
3. Update scheduler to handle one-time behavior (auto-disable)
4. Update ScheduleForm with type selector and datetime picker

### Phase 3: Timezone Support
**Effort: 0.5 day**

1. Add `timezone` column to schema
2. Update `getNextRunTime()` to use schedule's timezone
3. Add timezone selector to ScheduleForm
4. Update template variable expansion for local time

### Phase 4: Execution History
**Effort: 1-2 days**

1. Create `schedule_runs` table
2. Add State Protocol schema for `scheduleRuns`
3. Update executor to create/update run records
4. Build Execution History UI component

### Phase 5: Retry Logic
**Effort: 1 day**

1. Add retry columns to schedules table
2. Implement exponential backoff in executor
3. Add retry config to ScheduleForm
4. Track retry chains in UI

### Phase 6: Polish
**Effort: 1 day**

1. Browser notifications for failures
2. Statistics dashboard (success rate, avg duration)
3. Template variable documentation in UI
4. Error handling edge cases

**Total Estimated Effort: 5-8 days**

---

## 9. Open Questions

### 9.1 Decided

| Question | Decision | Rationale |
|----------|----------|-----------|
| New table vs thread metadata for runs? | New `schedule_runs` table | Separation of concerns, handles pre-thread failures |
| One-time: auto-disable or auto-delete? | Auto-disable | Preserves audit trail |
| Schema: discriminated union or optional fields? | Discriminated union | Type safety, no invalid states |
| Approval policy? | Pre-approve via allowedTools | Safe, explicit, no runtime blocking |
| Timezone library? | Keep cron-parser + add date-fns-tz | cron-parser already has tz support |

### 9.2 Still Open

1. **Should scheduled runs timeout?**
   - Proposal: Add `maxDurationMs` field (default: 5 minutes)
   - Cancel thread if exceeded
   
2. **Should we support "run immediately" for testing?**
   - Proposal: Yes, add "Run Now" button in UI
   - Creates run with `triggered_by='manual'`

3. **What happens if hub restarts during a run?**
   - Proposal: Mark orphaned 'running' records as 'failed' on startup
   - Resume schedule from `next_run_at`

4. **Should failed one-time schedules be retryable?**
   - Proposal: Yes, if retry enabled
   - After max retries, stays disabled

5. **Rate limiting for schedules?**
   - Proposal: Minimum interval of 1 minute between runs
   - Prevents accidental `* * * * * *` every second

---

## Appendix: Files to Create/Modify

### New Files
- `packages/hub/src/scheduler/executor.ts` - Schedule execution logic
- `packages/hub/src/approval/schedule-policy.ts` - Auto-approval policy
- `packages/hub/src/db/queries/schedule-runs.ts` - Run history queries
- `packages/web/src/components/schedules/ExecutionHistory.tsx` - History UI
- `packages/web/src/components/schedules/TimezoneSelect.tsx` - Timezone picker
- `packages/web/src/routes/schedules/$id.tsx` - Schedule detail page

### Modified Files
- `packages/hub/src/server.ts` - Wire up scheduler
- `packages/hub/src/scheduler/index.ts` - Handle one-time schedules
- `packages/hub/src/scheduler/cron.ts` - Timezone in cron parsing
- `packages/hub/src/db/drizzle-schema.ts` - New columns and tables
- `packages/core/src/types/schedule.ts` - Discriminated union
- `packages/core/src/schemas/schedule.ts` - Zod schemas
- `packages/core/src/state/schema.ts` - scheduleRuns collection
- `packages/web/src/components/schedules/ScheduleForm.tsx` - Type selector, timezone
- `packages/cli/src/commands/dev.ts` - Initialize schedules database

---

## Approval

Please review this design and provide feedback on:

1. **Scope** - Is this the right set of features for v1?
2. **Schema** - Any concerns with the discriminated union approach?
3. **Execution flow** - Does the trigger → thread → agent flow make sense?
4. **Approval policy** - Is pre-approve via allowedTools sufficient?
5. **Priority** - Which phases are most important to you?

Once approved, implementation can begin with Phase 1 (Core Execution).
