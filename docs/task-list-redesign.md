# Task List Redesign - Things 3 Inspired GTD

## Overview

A redesign of the task management system to support a Things 3-inspired GTD workflow optimized for:
1. **Zero-friction capture** - Quick inbox entry without decisions
2. **Daily planning** - Explicit "Today" commitment for 3-5 priority tasks
3. **Weekly triage** - Process inbox items into temporal buckets
4. **Quick wins** - Surface small tasks that can be knocked out immediately
5. **Future AI agent integration** - Reserved fields and status for agent workflows

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Status model | Temporal buckets (inbox/today/upcoming/anytime/someday/waiting/done/cancelled) | Things 3 pattern - "Today" is explicit commitment, not computed |
| Today rollover | Auto-rollover (sticky) | Unfinished Today tasks stay in Today until explicitly moved |
| Eisenhower quadrant | Remove computed quadrants | Replace with explicit status; priority remains for sorting |
| Scheduled tasks | `scheduled_at` surfaces to Today | Tasks scheduled for today appear in Today view |
| Agent integration | Future enhancement | Not in schema yet; will add when implementing agent workflows |
| Context/energy | Use tags | Existing tag system is sufficient; no dedicated fields needed |

## Data Model Changes

### New Status Values

```typescript
// Old status model
type TaskStatus = 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled';

// New status model (Things 3 inspired)
type TaskStatus = 
  | 'inbox'      // Captured, needs processing
  | 'today'      // Committed to do today (explicit, auto-rollover)
  | 'upcoming'   // Scheduled for specific future date (uses scheduled_at)
  | 'anytime'    // Available, no time commitment
  | 'someday'    // Maybe later, hidden from daily view
  | 'waiting'    // Blocked on something/someone
  | 'done'       // Completed
  | 'cancelled'; // Abandoned
```

### Database Changes

**No new columns required.** The existing schema already has the fields we need:
- `status` - Will use new values (today, upcoming, anytime, someday, waiting)
- `scheduled_at` - Already exists, will now be used for Upcoming tasks
- `tags` - Use for context filtering (@computer, @errands, etc.)

```sql
-- Only need a new index for scheduled_at queries
CREATE INDEX idx_tasks_scheduled_at ON tasks(scheduled_at);
```

**Future Enhancement (Agent Integration):**
When implementing AI agent delegation, we'll add:
- `agent_status` - 'none' | 'queued' | 'working' | 'needs_input' | 'completed' | 'failed'
- `agent_assigned_at` - When task was delegated
- `agent_last_activity_at` - Last agent activity timestamp

These fields are **not included in this implementation** - just reserved for future work.

### Field Mapping

| Old Field | New Field | Notes |
|-----------|-----------|-------|
| `status: 'inbox'` | `status: 'inbox'` | Unchanged |
| `status: 'todo'` | `status: 'anytime'` | Default migration for unscheduled tasks |
| `status: 'in_progress'` | `status: 'today'` | Merge into today (in-progress is implicit) |
| `status: 'done'` | `status: 'done'` | Unchanged |
| `status: 'cancelled'` | `status: 'cancelled'` | Unchanged |
| `scheduled_at` (unused) | `scheduled_at` | Now used for "Upcoming" status |
| `priority` | `priority` | Keep for sorting within views |
| `tags` | `tags` | Use for context (@computer, @errands, etc.) |

## UI/UX Design

### Navigation Structure

```
Sidebar:
├── 📥 Inbox (12)           ← Quick capture landing
├── 📅 Today (5)            ← Daily focus (explicit commitment)
├── 📆 Upcoming             ← Scheduled by date
├── ⭐ Anytime              ← Available, not scheduled
├── 💭 Someday              ← Maybe later
├── ⏳ Waiting (3)          ← Blocked/delegated to humans
└── ✓ Completed             ← Logbook
```

**Future:** Add "🤖 Agent" section when implementing agent delegation.

### View Components

#### 1. Quick Capture Modal (Cmd+N)
- Minimal: title only, optional inline tags
- Auto-status: `inbox`
- Goal: < 3 seconds from thought to captured

#### 2. Today View
- Morning ritual: Review and plan day
- Shows:
  - Tasks with `status: 'today'`
  - Tasks with `scheduled_at` = today (surfaced from Upcoming)
  - Overdue tasks (scheduled_at < today)
- Manual drag-and-drop ordering
- Priority sorting within view

#### 3. Inbox View (Triage)
- Process each item with action buttons:
  - **Today** → `status: 'today'`
  - **Schedule...** → `status: 'upcoming'` + pick date
  - **Anytime** → `status: 'anytime'`
  - **Someday** → `status: 'someday'`
  - **🤖 Agent** → Future: delegate to agent
  - **Delete** → `status: 'cancelled'`

#### 4. Upcoming View
- Calendar-style view of `scheduled_at` dates
- Group by: Today, Tomorrow, This Week, Next Week, Later

#### 5. Anytime/Someday Views
- Simple lists with sorting by priority/created date
- Someday is "hidden" from daily workflow

### Rollover Behavior

**Auto-rollover (Things 3 style):**
- Tasks with `status: 'today'` remain in Today indefinitely
- No automatic date tracking for "when committed to today"
- User must explicitly move tasks to Upcoming/Anytime/Someday

**Scheduled tasks surface automatically:**
- Tasks with `status: 'upcoming'` and `scheduled_at <= today` appear in Today view
- Visual indicator distinguishes "committed Today" vs "scheduled for today"

## Implementation Plan

### Phase 1: Database Schema Migration
**Files to modify:**
- `packages/hub/src/db/drizzle-schema.ts` - Add index for scheduled_at
- Run: `bun run db:generate` then `bun run db:migrate`
- Run: `bunx drizzle-zero generate` to update Zero schema

**Schema changes:**
```typescript
// packages/hub/src/db/drizzle-schema.ts
export const tasks = pgTable('tasks', {
  // ... existing fields (no new columns needed) ...
}, (table) => ({
  // ... existing indexes ...
  scheduledAtIdx: index('idx_tasks_scheduled_at').on(table.scheduled_at),
}));
```

**Note:** No new columns are required. We're reusing existing fields:
- `status` - New values (today, upcoming, anytime, someday, waiting)
- `scheduled_at` - Already exists, now actively used
- `tags` - For context filtering

### Phase 2: Zero Schema Update
**Files to modify:**
- `packages/app/src/store/zero-schema.ts` - Copy from generated file

**After running `bunx drizzle-zero generate`:**
```bash
cp packages/hub/src/db/zero-schema.generated.ts packages/app/src/store/zero-schema.ts
```

### Phase 3: Update App Types
**Files to modify:**
- `packages/app/src/types/task.ts`

```typescript
// packages/app/src/types/task.ts

export type TaskStatus = 
  | 'inbox'
  | 'today'
  | 'upcoming'
  | 'anytime'
  | 'someday'
  | 'waiting'
  | 'done'
  | 'cancelled';

export type TaskPriority = 'high' | 'medium' | 'low';

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  
  // Dates
  dueDate?: Date;        // Hard deadline
  scheduledAt?: Date;    // When to work on it (for Upcoming)
  completedAt?: Date;
  createdAt: Date;
  
  // Organization
  tags: string[];        // Also used for context (@computer, @errands, etc.)
  project?: string;
  
  // Obsidian sync
  source: string;
  obsidianFile?: string;
  
  // Agent (reserved for future - not in DB yet)
  agentActionable?: boolean;
  
  // UI state
  sortOrder: string | null;
}
```

### Phase 4: Update Zero Queries
**Files to modify:**
- `packages/app/src/store/zero-queries.ts`

```typescript
// Add new queries for each view
const taskQueries = {
  // ... existing queries ...
  
  /** Tasks committed to today */
  today: defineQuery(() =>
    zql.tasks
      .where('status', 'today')
      .orderBy('sort_order', 'asc')
  ),
  
  /** Tasks scheduled for today or overdue (surfaces to Today view) */
  scheduledToday: defineQuery(
    z.object({ todayStart: z.number(), todayEnd: z.number() }),
    ({ args: { todayStart, todayEnd } }) =>
      zql.tasks
        .where(({ cmp, and, or }) =>
          and(
            cmp('status', 'upcoming'),
            or(
              cmp('scheduled_at', '<=', todayEnd),
              cmp('scheduled_at', '<', todayStart)  // Overdue
            )
          )
        )
        .orderBy('scheduled_at', 'asc')
  ),
  
  /** Upcoming tasks (scheduled for future) */
  upcoming: defineQuery(() =>
    zql.tasks
      .where('status', 'upcoming')
      .orderBy('scheduled_at', 'asc')
  ),
  
  /** Anytime tasks */
  anytime: defineQuery(() =>
    zql.tasks
      .where('status', 'anytime')
      .orderBy('sort_order', 'asc')
  ),
  
  /** Someday tasks */
  someday: defineQuery(() =>
    zql.tasks
      .where('status', 'someday')
      .orderBy('created_at', 'desc')
  ),
  
  /** Waiting/blocked tasks */
  waiting: defineQuery(() =>
    zql.tasks
      .where('status', 'waiting')
      .orderBy('created_at', 'desc')
  ),
  
  /** Completed tasks (logbook) */
  completed: defineQuery(() =>
    zql.tasks
      .where('status', 'done')
      .orderBy('completed_at', 'desc')
      .limit(100)
  ),
};
```

### Phase 5: Update Zero Mutators
**Files to modify:**
- `packages/app/src/store/zero-mutators.ts`

Add new mutator for triage actions:
```typescript
const taskMutators = {
  // ... existing create/update/delete mutators ...
  
  /** Move task to a different status (triage action) */
  moveToStatus: defineMutator(
    z.object({
      id: z.string(),
      status: z.string(),
      scheduled_at: z.number().optional(),  // For 'upcoming' status
      timestamp: z.number(),
    }),
    async ({ tx, args }) => {
      await tx.mutate.tasks.update({
        id: args.id,
        status: args.status,
        scheduled_at: args.scheduled_at,
        updated_at: args.timestamp,
      });
    }
  ),
};
```

### Phase 6: Update use-tasks Hook
**Files to modify:**
- `packages/app/src/hooks/use-tasks.ts`

```typescript
// Remove quadrant computation logic
// Add new helper functions for status transitions

export function useTasks() {
  // ... existing setup ...
  
  // New: Move to status (triage action)
  const moveToStatus = useCallback(
    async (taskId: string, status: TaskStatus, scheduledAt?: Date) => {
      await zero.mutate(mutators.tasks.moveToStatus({
        id: taskId,
        status,
        scheduled_at: scheduledAt?.getTime(),
        timestamp: Date.now(),
      }));
    },
    [zero]
  );
  
  // New: Get tasks by status
  const getTasksByStatus = useCallback(
    (status: TaskStatus): Task[] => {
      return tasks.filter(t => t.status === status);
    },
    [tasks]
  );
  
  return {
    tasks,
    createTask,
    updateTask,
    deleteTask,
    toggleComplete,
    updateSortOrder,
    moveToStatus,        // New
    getTasksByStatus,    // New
  };
}
```

### Phase 7: New UI Components
**Files to create:**
- `packages/app/src/components/tasks/QuickCaptureModal.tsx`
- `packages/app/src/components/tasks/TodayView.tsx`
- `packages/app/src/components/tasks/TriageView.tsx`
- `packages/app/src/components/tasks/UpcomingView.tsx`
- `packages/app/src/components/tasks/TaskSidebar.tsx`

**Files to modify:**
- `packages/app/src/components/tasks/TaskDetailModal.tsx` - Update status options
- `packages/app/src/components/tasks/TaskList.tsx` - Remove quadrant logic

#### QuickCaptureModal.tsx
```typescript
// Minimal modal for fast inbox capture
// Cmd+N shortcut
// Just title + optional tags
// Auto-saves to inbox
```

#### TodayView.tsx
```typescript
// Shows:
// - Overdue (scheduled_at < today)
// - Due Today (scheduled_at = today)
// - Committed Today (status = 'today')
// - Quick Wins section (estimated_minutes <= 15)
// - Count of remaining tasks
```

#### TriageView.tsx
```typescript
// Card-based inbox processing
// One task at a time with action buttons
// Progress indicator (X of Y remaining)
```

### Phase 8: Route Updates
**Files to modify:**
- `packages/app/src/routes/tasks/index.tsx` - Update for new views

```typescript
// Add view parameter for different task views
validateSearch: (search) => ({
  view: search.view as 'today' | 'inbox' | 'upcoming' | 'anytime' | 'someday' | 'waiting' | 'all' || 'today',
}),
```

### Phase 9: Keyboard Shortcuts
**Files to modify:**
- `packages/app/src/components/layout/AppLayout.tsx` or create keyboard hook

```typescript
// Global shortcuts
// Cmd+N - Quick capture to inbox
// Cmd+T - Go to Today
// Cmd+I - Go to Inbox
```

### Phase 10: Data Migration
**Files to create:**
- `packages/hub/drizzle/XXXX_task_status_migration.sql`

```sql
-- Migrate existing tasks to new status model
UPDATE tasks SET status = 'anytime' WHERE status = 'todo';
UPDATE tasks SET status = 'today' WHERE status = 'in_progress';
-- Keep 'inbox', 'done', 'cancelled' unchanged
```

## File Change Summary

### New Files
| File | Purpose |
|------|---------|
| `packages/app/src/components/tasks/QuickCaptureModal.tsx` | Fast inbox capture (Cmd+N) |
| `packages/app/src/components/tasks/TodayView.tsx` | Daily focus view |
| `packages/app/src/components/tasks/TriageView.tsx` | Inbox processing UI |
| `packages/app/src/components/tasks/UpcomingView.tsx` | Calendar-style scheduled tasks |
| `packages/app/src/components/tasks/TaskSidebar.tsx` | Navigation with task counts |

### Modified Files
| File | Changes |
|------|---------|
| `packages/hub/src/db/drizzle-schema.ts` | Add scheduled_at index |
| `packages/app/src/store/zero-schema.ts` | Regenerate from drizzle-zero |
| `packages/app/src/store/zero-queries.ts` | Add status-based queries |
| `packages/app/src/store/zero-mutators.ts` | Add moveToStatus mutator |
| `packages/app/src/types/task.ts` | New status type, remove quadrant |
| `packages/app/src/hooks/use-tasks.ts` | Remove quadrant logic, add status helpers |
| `packages/app/src/components/tasks/TaskDetailModal.tsx` | Update status dropdown |
| `packages/app/src/components/tasks/TaskList.tsx` | Remove quadrant references |
| `packages/app/src/routes/tasks/index.tsx` | Add view routing |
| `packages/app/src/components/layout/AppSidebar.tsx` | Add task nav items |

### Deleted/Deprecated
| File/Code | Reason |
|-----------|--------|
| `TaskQuadrant` type | Replaced by explicit status |
| `TaskBoard.tsx` | Remove Eisenhower matrix (or keep as optional view) |
| `TaskQuadrant.tsx` | Component for matrix view |
| `TaskInbox.tsx` | Replaced by TriageView |
| `fieldsToQuadrant()` | Quadrant computation logic |
| `quadrantToFields()` | Reverse quadrant mapping |

## Migration Steps

```bash
# 1. Schema changes (add scheduled_at index)
cd packages/hub
# Edit src/db/drizzle-schema.ts to add index
bun run db:generate
bun run db:migrate

# 2. Regenerate Zero schema
bunx drizzle-zero generate
cp src/db/zero-schema.generated.ts ../app/src/store/zero-schema.ts

# 3. Data migration (run SQL to convert existing statuses)
# UPDATE tasks SET status = 'anytime' WHERE status = 'todo';
# UPDATE tasks SET status = 'today' WHERE status = 'in_progress';

# 4. Update app code
# Edit files as described in implementation phases

# 5. Test
cd packages/app
bun run dev
```

## Future Enhancements

### Agent Integration (Not in this implementation)

When implementing AI agent task delegation, add these fields to schema:

```typescript
interface AgentDelegation {
  agentStatus: 'none' | 'queued' | 'working' | 'needs_input' | 'completed' | 'failed';
  agentAssignedAt?: Date;
  agentLastActivityAt?: Date;
}
```

**Future UI:**
- "Send to Agent" action in triage
- Agent queue view showing delegated tasks
- Agent activity panel with progress
- Review/approve agent completions
- Add "🤖 Agent" section to sidebar

### Other Future Enhancements
- Recurring tasks
- Project grouping (schema has `project` field, UI doesn't use it yet)
- Natural language date parsing ("tomorrow", "next week")
- Time blocking / calendar integration

## Open Questions

1. **Keep Eisenhower Matrix?** - Could keep as optional "Power user" view
2. **Due date vs Scheduled date?** - `due_at` = hard deadline, `scheduled_at` = when to work on it
