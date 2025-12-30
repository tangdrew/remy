# Task Management System - Design Document

## Overview

A personal task management system integrated with the Remy hub, supporting multiple task sources (Obsidian vault, web UI, agent tools) with a central database as the source of truth.

**Key Design Decisions:**

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Source of truth | Database | Enables multi-source input, agent integration |
| Obsidian sync | Bidirectional (status only) | Keeps vault clean, prevents conflicts |
| File watching | Bun native (in-process) | No separate process, lightweight |
| Prioritization | Priority + due date → quadrant | Less manual tagging, more intuitive |
| Config location | Plugin file (`.remy/tasks.yaml`) | Consistent with schedule pattern |
| State sync | Outbox pattern → Durable Streams | Works with TanStack DB on clients |

---

## Core Principles

1. **Database is truth** - All task state lives in hub DB
2. **Multiple inputs** - Obsidian, web UI, agents can all create/modify tasks
3. **Obsidian sync** - Bidirectional for status only (completion writes back)
4. **Low friction capture** - Daily note + web inbox for quick entry
5. **Smart prioritization** - Eisenhower quadrants derived from priority + due date
6. **Agent-native** - Tasks are first-class for agent workflows
7. **Stream-synced** - All writes go through outbox for client sync

---

## Data Model

### Task Schema

```typescript
// packages/hub/src/db/drizzle-schema.ts

export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(),                    // UUID
  
  // Source tracking
  source: text('source').notNull(),               // 'obsidian' | 'web' | 'agent' | 'api'
  source_id: text('source_id'),                   // Obsidian: "filepath:line"
  
  // Core fields
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').default('inbox').notNull(), // 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled'
  
  // Prioritization (Eisenhower-compatible)
  priority: integer('priority').default(0),       // 0=none, 1=low, 2=medium, 3=high (importance)
  due_at: text('due_at'),                         // ISO-8601 (urgency derived from proximity)
  scheduled_at: text('scheduled_at'),             // When to work on it
  
  // Organization
  project: text('project'),                       // Optional project grouping
  tags: text('tags'),                             // JSON array of strings
  
  // Obsidian linkage
  obsidian_file: text('obsidian_file'),           // Vault-relative path
  obsidian_line: integer('obsidian_line'),        // Line number
  obsidian_checksum: text('obsidian_checksum'),   // Content hash for conflict detection
  obsidian_synced_at: text('obsidian_synced_at'), // Last sync timestamp
  
  // Agent integration
  thread_id: text('thread_id'),                   // Linked conversation
  agent_actionable: integer('agent_actionable').default(0), // Boolean: can agent execute?
  
  // Timestamps
  completed_at: text('completed_at'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
}, (table) => ({
  statusIdx: index('tasks_status_idx').on(table.status),
  dueIdx: index('tasks_due_idx').on(table.due_at),
  sourceIdx: index('tasks_source_idx').on(table.source, table.source_id),
}));
```

### State Schema (for Durable Streams)

```typescript
// packages/core/src/state/schema.ts

export const taskStateSchema = z.object({
  id: z.string(),
  source: z.string(),
  source_id: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.enum(['inbox', 'todo', 'in_progress', 'done', 'cancelled']),
  priority: z.number().int().min(0).max(3),
  due_at: z.string().nullable(),
  scheduled_at: z.string().nullable(),
  project: z.string().nullable(),
  tags: z.string().nullable(),           // JSON array
  obsidian_file: z.string().nullable(),
  obsidian_line: z.number().int().nullable(),
  obsidian_checksum: z.string().nullable(),
  obsidian_synced_at: z.string().nullable(),
  thread_id: z.string().nullable(),
  agent_actionable: z.boolean(),
  completed_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

// Add to stateSchema:
tasks: {
  schema: taskStateSchema,
  type: 'task',
  primaryKey: 'id',
}
```

### Eisenhower Quadrant Derivation

```typescript
// Computed at query time, not stored
type Quadrant = 'do' | 'schedule' | 'delegate' | 'drop';

function deriveQuadrant(task: Task, urgencyThresholdDays = 3): Quadrant {
  const isImportant = task.priority >= 2;  // medium or high
  const isUrgent = task.due_at && isWithinDays(task.due_at, urgencyThresholdDays);
  
  if (isImportant && isUrgent) return 'do';        // Do First
  if (isImportant && !isUrgent) return 'schedule'; // Schedule
  if (!isImportant && isUrgent) return 'delegate'; // Delegate (or do quickly)
  return 'drop';                                    // Eliminate / Maybe
}
```

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                           Task Sources                                │
├─────────────────┬─────────────────┬──────────────────┬───────────────┤
│  Obsidian Vault │    Web UI       │   Agent Tools    │     API       │
│  (file watcher) │   (inbox form)  │  (task_create)   │  (REST/WS)    │
└────────┬────────┴────────┬────────┴────────┬─────────┴───────┬───────┘
         │                 │                 │                 │
         ▼                 ▼                 ▼                 ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      Task Service (packages/hub)                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  │
│  │   Sync      │  │   CRUD      │  │   Query     │  │   Outbox    │  │
│  │   Plugin    │  │   Ops       │  │   Engine    │  │   Events    │  │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                SQLite (tasks table) + Outbox                          │
└──────────────────────────────────────────────────────────────────────┘
                                │
                    ┌───────────┴───────────┐
                    ▼                       ▼
             ┌───────────┐           ┌───────────┐
             │  Durable  │           │  Stream   │
             │  Streams  │◄─────────▶│  Manager  │
             └───────────┘           └───────────┘
                    │
        ┌───────────┼───────────┐
        ▼           ▼           ▼
 ┌───────────┐ ┌───────────┐ ┌───────────┐
 │  Web UI   │ │   Daily   │ │  Agent    │
 │(TanStack) │ │   Digest  │ │  Executor │
 └───────────┘ └───────────┘ └───────────┘
```

---

## Obsidian Sync Plugin

### Configuration

```yaml
# .remy/tasks.yaml
obsidian:
  vault_path: "/Users/andrew/Documents/Obsidian/Main"
  watch_patterns:
    - "Daily/*.md"        # Daily notes
    - "Projects/**/*.md"  # Project notes
  ignore_patterns:
    - "Templates/**"
    - ".obsidian/**"
  
sync:
  debounce_ms: 2000        # Wait 2s after last change before syncing
  min_interval_ms: 10000   # At least 10s between syncs (rate limit)
  write_back_enabled: true # Write completion status back to Obsidian
```

### Plugin Architecture

```typescript
// packages/hub/src/plugins/obsidian-tasks/index.ts

import { watch } from 'fs';

export interface ObsidianTasksPluginConfig {
  vaultPath: string;
  watchPatterns: string[];
  ignorePatterns: string[];
  debounceMs: number;
  minIntervalMs: number;
  writeBackEnabled: boolean;
}

export class ObsidianTasksPlugin {
  private watcher: ReturnType<typeof watch> | null = null;
  private syncState: SyncState;
  private debounceTimer: Timer | null = null;
  private lastSyncTime = 0;
  
  constructor(
    private config: ObsidianTasksPluginConfig,
    private taskService: TaskService,
  ) {
    this.syncState = {
      pendingWrites: new Set(),
      lastWriteTimestamp: new Map(),
    };
  }
  
  async start(): Promise<void> {
    // Initial sync
    await this.fullSync();
    
    // Start watching
    this.startWatching();
  }
  
  stop(): void {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }
  
  private startWatching(): void {
    // Use Bun's native file watcher
    // Watch the vault directory recursively
    this.watcher = watch(
      this.config.vaultPath,
      { recursive: true },
      (event, filename) => {
        if (!filename) return;
        if (!this.shouldWatch(filename)) return;
        if (this.syncState.pendingWrites.has(filename)) {
          // We triggered this change, ignore
          this.syncState.pendingWrites.delete(filename);
          return;
        }
        
        this.scheduleSync();
      }
    );
  }
  
  private scheduleSync(): void {
    // Debounce
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    
    this.debounceTimer = setTimeout(async () => {
      // Rate limit check
      const now = Date.now();
      if (now - this.lastSyncTime < this.config.minIntervalMs) {
        // Reschedule for later
        this.scheduleSync();
        return;
      }
      
      this.lastSyncTime = now;
      await this.incrementalSync();
    }, this.config.debounceMs);
  }
}
```

### Sync Flow

```
┌─────────────────┐
│  Obsidian Vault │
│  (.md files)    │
└────────┬────────┘
         │ file change detected
         ▼
┌─────────────────┐
│  Bun File Watch │ ◄── debounce 2s, rate limit 10s
│  (in hub proc)  │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Task Parser    │ ◄── existing MarkdownTaskParser
│  (extract)      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Diff Engine    │ ◄── existing diff-tasks.ts
│  (compare)      │
└────────┬────────┘
         │
    ┌────┴────┐
    ▼         ▼
┌───────┐ ┌───────┐
│ New   │ │Changed│ ──► Upsert to DB (with outbox event)
│ Tasks │ │ Tasks │
└───────┘ └───────┘
    │
    ▼
┌───────────────────┐
│ Completed in DB?  │ ──► Write back to Obsidian (- [ ] → - [x])
│ (status check)    │
└───────────────────┘
```

### Write-Back Rules

| Change in DB | Write to Obsidian? |
|--------------|-------------------|
| Status → done | Yes - Update `- [ ]` to `- [x]` |
| Status → cancelled | Yes - Update `- [ ]` to `- [-]` |
| Priority changed | No |
| Due date changed | No |
| Task created (non-Obsidian) | No |

### Loop Prevention

```typescript
interface SyncState {
  pendingWrites: Set<string>;           // Files we're about to modify
  lastWriteTimestamp: Map<string, number>; // File → last write time
}

// Before writing to Obsidian:
syncState.pendingWrites.add(filepath);
await writeCheckboxUpdate(filepath, line, newStatus);

// On file change event:
if (syncState.pendingWrites.has(filename)) {
  // We triggered this change, ignore it
  syncState.pendingWrites.delete(filename);
  return;
}
```

---

## Task Service

### Query Module

```typescript
// packages/hub/src/db/queries/tasks.ts

import { stateSchema } from '@remy/core/state/schema';
import { and, eq, gte, isNull, lte, or } from 'drizzle-orm';
import type { HubDatabase } from '../drizzle-client';
import { outbox, tasks } from '../drizzle-schema';

export interface TaskFilters {
  status?: TaskStatus | 'active';  // 'active' = not done/cancelled
  quadrant?: 'do' | 'schedule' | 'delegate' | 'drop';
  due?: 'today' | 'overdue' | 'week' | 'upcoming' | 'none';
  project?: string;
  tag?: string;
  source?: TaskSource;
  limit?: number;
}

/**
 * Create a task with outbox event for stream sync
 */
export async function createTask(
  db: HubDatabase,
  input: CreateTaskInput
): Promise<Task> {
  const id = generateTaskId();
  const now = new Date().toISOString();
  
  const taskData = {
    id,
    source: input.source ?? 'web',
    source_id: input.sourceId ?? null,
    title: input.title,
    description: input.description ?? null,
    status: input.status ?? 'inbox',
    priority: input.priority ?? 0,
    due_at: input.dueAt ?? null,
    scheduled_at: input.scheduledAt ?? null,
    project: input.project ?? null,
    tags: input.tags ? JSON.stringify(input.tags) : null,
    obsidian_file: input.obsidianFile ?? null,
    obsidian_line: input.obsidianLine ?? null,
    obsidian_checksum: input.obsidianChecksum ?? null,
    obsidian_synced_at: input.obsidianSyncedAt ?? null,
    thread_id: input.threadId ?? null,
    agent_actionable: input.agentActionable ? 1 : 0,
    completed_at: null,
    created_at: now,
    updated_at: now,
  };
  
  // Transaction: insert task + outbox event
  const result = db.transaction((tx) => {
    tx.insert(tasks).values(taskData).run();
    
    // Create State Protocol event
    const event = stateSchema.tasks.insert({ value: taskData });
    
    // Insert outbox event for stream sync
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run();
    
    return taskData;
  });
  
  return rowToTask(result);
}

/**
 * Update a task with outbox event for stream sync
 */
export async function updateTask(
  db: HubDatabase,
  id: string,
  input: UpdateTaskInput
): Promise<Task | null> {
  const now = new Date().toISOString();
  
  const result = db.transaction((tx) => {
    const current = tx.select().from(tasks).where(eq(tasks.id, id)).get();
    if (!current) return null;
    
    const updates = {
      ...input,
      updated_at: now,
      // Set completed_at when status changes to done
      completed_at: input.status === 'done' ? now : 
                    input.status && input.status !== 'done' ? null : 
                    current.completed_at,
    };
    
    tx.update(tasks).set(updates).where(eq(tasks.id, id)).run();
    
    const updated = tx.select().from(tasks).where(eq(tasks.id, id)).get();
    if (!updated) throw new Error('Failed to retrieve updated task');
    
    // Create State Protocol event
    const event = stateSchema.tasks.update({ value: updated, oldValue: current });
    
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run();
    
    return updated;
  });
  
  return result ? rowToTask(result) : null;
}

/**
 * List tasks with filters
 */
export function listTasks(db: HubDatabase, filters: TaskFilters = {}): Task[] {
  let query = db.select().from(tasks);
  const conditions = [];
  
  // Status filter
  if (filters.status === 'active') {
    conditions.push(
      and(
        neq(tasks.status, 'done'),
        neq(tasks.status, 'cancelled')
      )
    );
  } else if (filters.status) {
    conditions.push(eq(tasks.status, filters.status));
  }
  
  // Due date filter
  if (filters.due) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString();
    
    switch (filters.due) {
      case 'overdue':
        conditions.push(
          and(
            isNotNull(tasks.due_at),
            lt(tasks.due_at, todayStr)
          )
        );
        break;
      case 'today':
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        conditions.push(
          and(
            gte(tasks.due_at, todayStr),
            lt(tasks.due_at, tomorrow.toISOString())
          )
        );
        break;
      // ... other cases
    }
  }
  
  if (conditions.length > 0) {
    query = query.where(and(...conditions));
  }
  
  const rows = query.limit(filters.limit ?? 100).all();
  return rows.map(rowToTask);
}

/**
 * Get today's tasks + overdue (for digest/UI)
 */
export function getTodayView(db: HubDatabase): {
  overdue: Task[];
  today: Task[];
  highPriorityNoDate: Task[];
} {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  
  const allActive = listTasks(db, { status: 'active' });
  
  return {
    overdue: allActive.filter(t => 
      t.dueAt && new Date(t.dueAt) < today
    ),
    today: allActive.filter(t => 
      t.dueAt && 
      new Date(t.dueAt) >= today && 
      new Date(t.dueAt) < tomorrow
    ),
    highPriorityNoDate: allActive.filter(t => 
      t.priority >= 2 && !t.dueAt
    ),
  };
}
```

---

## Agent Tools

### Tool: `task_list`

```typescript
{
  name: 'task_list',
  description: 'List tasks with optional filters. Returns tasks sorted by priority and due date.',
  parameters: z.object({
    status: z.enum(['inbox', 'todo', 'in_progress', 'done', 'cancelled', 'active']).optional()
      .describe('Filter by status. "active" means not done or cancelled.'),
    quadrant: z.enum(['do', 'schedule', 'delegate', 'drop']).optional()
      .describe('Filter by Eisenhower quadrant (derived from priority + due date).'),
    due: z.enum(['today', 'overdue', 'week', 'upcoming', 'none']).optional()
      .describe('Filter by due date proximity.'),
    project: z.string().optional()
      .describe('Filter by project name.'),
    tag: z.string().optional()
      .describe('Filter by tag.'),
    limit: z.number().int().min(1).max(100).default(20)
      .describe('Maximum number of tasks to return.'),
  }),
  execute: async ({ status, quadrant, due, project, tag, limit }) => {
    const tasks = await listTasks(db, { status, quadrant, due, project, tag, limit });
    return formatTaskList(tasks);
  }
}
```

### Tool: `task_create`

```typescript
{
  name: 'task_create',
  description: 'Create a new task. By default, tasks go to inbox status.',
  parameters: z.object({
    title: z.string().describe('Task title (required).'),
    description: z.string().optional().describe('Detailed description.'),
    status: z.enum(['inbox', 'todo', 'in_progress']).default('inbox')
      .describe('Initial status.'),
    priority: z.number().int().min(0).max(3).default(0)
      .describe('0=none, 1=low, 2=medium, 3=high.'),
    due_at: z.string().optional()
      .describe('Due date in ISO-8601 format.'),
    scheduled_at: z.string().optional()
      .describe('When to work on this task (ISO-8601).'),
    project: z.string().optional()
      .describe('Project name for grouping.'),
    tags: z.array(z.string()).optional()
      .describe('Tags for categorization.'),
    agent_actionable: z.boolean().default(false)
      .describe('Whether this task can be executed by an agent.'),
  }),
  execute: async (input) => {
    const task = await createTask(db, {
      ...input,
      source: 'agent',
    });
    return `Created task: ${task.title} (${task.id})`;
  }
}
```

### Tool: `task_update`

```typescript
{
  name: 'task_update',
  description: 'Update an existing task. Only provided fields will be changed.',
  parameters: z.object({
    id: z.string().describe('Task ID (required).'),
    title: z.string().optional(),
    description: z.string().optional(),
    status: z.enum(['inbox', 'todo', 'in_progress', 'done', 'cancelled']).optional(),
    priority: z.number().int().min(0).max(3).optional(),
    due_at: z.string().nullable().optional()
      .describe('Due date (ISO-8601) or null to remove.'),
    scheduled_at: z.string().nullable().optional(),
    project: z.string().nullable().optional(),
    tags: z.array(z.string()).optional(),
  }),
  execute: async ({ id, ...updates }) => {
    const task = await updateTask(db, id, updates);
    if (!task) return `Task not found: ${id}`;
    return `Updated task: ${task.title}`;
  }
}
```

### Tool: `task_complete`

```typescript
{
  name: 'task_complete',
  description: 'Mark a task as done. This will also update the checkbox in Obsidian if the task originated there.',
  parameters: z.object({
    id: z.string().describe('Task ID (required).'),
    notes: z.string().optional()
      .describe('Optional completion notes.'),
  }),
  execute: async ({ id, notes }) => {
    const task = await updateTask(db, id, { 
      status: 'done',
      description: notes ? `${task.description ?? ''}\n\n---\nCompletion notes: ${notes}` : undefined,
    });
    if (!task) return `Task not found: ${id}`;
    
    // Trigger Obsidian write-back if applicable
    if (task.source === 'obsidian' && task.obsidianFile) {
      await obsidianSyncPlugin.writeBackCompletion(task);
    }
    
    return `Completed task: ${task.title}`;
  }
}
```

---

## Web UI Components

### Views

#### 1. Inbox View
- List of `status='inbox'` tasks
- Quick actions: Set priority, set due date, move to todo
- Keyboard shortcuts for rapid processing (j/k nav, 1-3 priority, d for due)

#### 2. Today View
- Tasks due today + overdue
- Sorted by: overdue first (red), then due today (amber), then by priority
- Visual indicator for overdue vs due today

#### 3. Eisenhower Matrix View

```
┌─────────────────────────────────┬─────────────────────────────────┐
│           DO FIRST              │            SCHEDULE             │
│     (Important + Urgent)        │      (Important + Not Urgent)   │
│                                 │                                 │
│   Priority: 2-3                 │   Priority: 2-3                 │
│   Due: within 3 days            │   Due: none or > 3 days         │
│                                 │                                 │
├─────────────────────────────────┼─────────────────────────────────┤
│           DELEGATE              │             DROP                │
│    (Not Important + Urgent)     │    (Not Important + Not Urgent) │
│                                 │                                 │
│   Priority: 0-1                 │   Priority: 0-1                 │
│   Due: within 3 days            │   Due: none or > 3 days         │
│                                 │                                 │
└─────────────────────────────────┴─────────────────────────────────┘
```

#### 4. Quick Capture (Inbox Form)
- Floating button or keyboard shortcut (Cmd+K)
- Single text field for title
- Optional inline: priority pills, due date picker
- Auto-status: `inbox`
- Auto-source: `web`

### UI State Indicators

| State | Visual |
|-------|--------|
| Overdue | Red badge/background |
| Due today | Amber/yellow badge |
| Due this week | Subtle indicator |
| High priority | Bold text, colored dot |
| From Obsidian | Obsidian icon badge |
| Agent actionable | Robot icon |
| In progress | Blue indicator |

### Real-time Updates

The web UI uses TanStack DB with `createStreamDB` to automatically sync task changes:

```typescript
// packages/web/src/store/db.ts
import { createStreamDB } from '@durable-streams/tanstack';
import { stateSchema } from '@remy/core/state/schema';

export const db = createStreamDB({
  streamUrl: `${HUB_URL}/streams/state:default`,
  schema: stateSchema,
});

// In components:
const tasks = useLiveQuery(() => 
  db.tasks.where({ status: 'active' }).toArray()
);
```

---

## Daily Digest Integration

### Task Context Injection

```typescript
// packages/hub/src/scheduler/digest-context.ts

export interface DigestTaskContext {
  overdue: Task[];
  dueToday: Task[];
  highPriorityUnscheduled: Task[];
  recentlyCompleted: Task[];
  inboxCount: number;
}

export async function getDigestTaskContext(db: HubDatabase): Promise<DigestTaskContext> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  
  const activeTasks = listTasks(db, { status: 'active' });
  const recentDone = listTasks(db, { status: 'done' })
    .filter(t => t.completedAt && new Date(t.completedAt) >= yesterday);
  
  return {
    overdue: activeTasks.filter(t => t.dueAt && new Date(t.dueAt) < today),
    dueToday: activeTasks.filter(t => {
      if (!t.dueAt) return false;
      const due = new Date(t.dueAt);
      return due >= today && due < new Date(today.getTime() + 86400000);
    }),
    highPriorityUnscheduled: activeTasks.filter(t => t.priority >= 2 && !t.dueAt),
    recentlyCompleted: recentDone,
    inboxCount: activeTasks.filter(t => t.status === 'inbox').length,
  };
}

// In digest prompt template:
export function formatTaskContextForPrompt(ctx: DigestTaskContext): string {
  const sections = [];
  
  if (ctx.overdue.length > 0) {
    sections.push(`**Overdue Tasks (${ctx.overdue.length}):**\n${
      ctx.overdue.map(t => `- ${t.title} (due ${formatDate(t.dueAt)})`).join('\n')
    }`);
  }
  
  if (ctx.dueToday.length > 0) {
    sections.push(`**Due Today (${ctx.dueToday.length}):**\n${
      ctx.dueToday.map(t => `- ${t.title}`).join('\n')
    }`);
  }
  
  if (ctx.highPriorityUnscheduled.length > 0) {
    sections.push(`**High Priority (needs scheduling):**\n${
      ctx.highPriorityUnscheduled.map(t => `- ${t.title}`).join('\n')
    }`);
  }
  
  if (ctx.inboxCount > 0) {
    sections.push(`**Inbox:** ${ctx.inboxCount} items need processing`);
  }
  
  if (ctx.recentlyCompleted.length > 0) {
    sections.push(`**Recently Completed:** ${ctx.recentlyCompleted.length} tasks since yesterday`);
  }
  
  return sections.join('\n\n');
}
```

---

## Implementation Phases

### Phase 1: Core Infrastructure
**Effort: ~3-4 days**

- [ ] Add `tasks` table to drizzle-schema.ts
- [ ] Add `taskStateSchema` to core state schema
- [ ] Create `packages/hub/src/db/queries/tasks.ts` with CRUD + outbox
- [ ] Export from queries/index.ts
- [ ] Run migration
- [ ] Basic unit tests

### Phase 2: Agent Tools
**Effort: ~1-2 days**

- [ ] Implement `task_list` tool
- [ ] Implement `task_create` tool  
- [ ] Implement `task_update` tool
- [ ] Implement `task_complete` tool
- [ ] Register tools with agent
- [ ] Integration tests

### Phase 3: Obsidian Sync Plugin
**Effort: ~2-3 days**

- [ ] Create plugin config schema (`.remy/tasks.yaml`)
- [ ] Create `packages/hub/src/plugins/obsidian-tasks/` directory
- [ ] Implement file watcher using Bun native API
- [ ] Implement sync engine (extract → diff → upsert)
- [ ] Implement write-back for completions
- [ ] Loop prevention logic
- [ ] Rate limiting / debounce
- [ ] Plugin lifecycle (start/stop with hub)

### Phase 4: Web UI
**Effort: ~3-4 days**

- [ ] Add tasks to TanStack DB schema
- [ ] Task list component with status indicators
- [ ] Inbox view with quick actions
- [ ] Today view (overdue + today)
- [ ] Eisenhower matrix view
- [ ] Quick capture form (Cmd+K)
- [ ] Real-time updates via stream

### Phase 5: Digest Integration
**Effort: ~1 day**

- [ ] Implement `getDigestTaskContext()`
- [ ] Add task context to digest prompt template
- [ ] Test with daily digest schedule

---

## Future Enhancements (Out of Scope)

- Recurring tasks
- Push/desktop notifications  
- External app sync (TickTick, Things)
- Time blocking / calendar integration
- Task dependencies
- Natural language due dates ("tomorrow", "next week")
- Subtasks / checklists
- Time tracking

---

## Open Questions / Notes

1. **Bun file watcher stability** - Bun's `fs.watch` should work for this use case. If issues arise, can fall back to polling or chokidar.

2. **Obsidian vault location** - Configured via `.remy/tasks.yaml`. Plugin loads config on startup.

3. **Conflict resolution** - Last-write-wins. If edited in both Obsidian and UI, the most recent update takes precedence.

4. **Stream sync latency** - Outbox publisher polls every 100ms by default. For tasks, this is fine (not real-time critical like chat).

5. **Multi-vault support** - Current design supports one vault. Could extend config to support multiple vaults with prefixed source_ids.
