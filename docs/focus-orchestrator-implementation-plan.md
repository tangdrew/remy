# Focus Mode & Orchestrator Implementation Plan

**Based on:** `docs/focus-orchestrator-design.md`
**Target:** `packages/app/` only
**Date:** 2025-01-15

---

## Table of Contents

1. [Overview](#1-overview)
2. [Phase 1: Data Model & Schema Changes](#2-phase-1-data-model--schema-changes)
3. [Phase 2: Zero Store Updates](#3-phase-2-zero-store-updates)
4. [Phase 3: Hooks & Utilities](#4-phase-3-hooks--utilities)
5. [Phase 4: Focus Mode Implementation](#5-phase-4-focus-mode-implementation)
6. [Phase 5: Orchestrator Mode Implementation](#6-phase-5-orchestrator-mode-implementation)
7. [Phase 6: Triage Queue](#7-phase-6-triage-queue)
8. [Phase 7: Integration & Entry Points](#8-phase-7-integration--entry-points)
9. [File Change Summary](#9-file-change-summary)

---

## 1. Overview

### Goals
- Enable users to work on tasks with AI assistance via Focus Mode
- Enable users to manage multiple active tasks via Orchestrator Mode
- Link threads to tasks (one task → many threads)
- Add `waiting` state to threads for human-in-the-loop patterns

### Key Architectural Decisions
- **Thread-Task Relationship:** One task can have many threads (via `task_id` on threads table)
- **Execution State:** Computed from threads, not stored (idle/active/blocked)
- **Waiting State:** Explicit thread status triggered by AI tool or manual pause
- **Zero Sync:** All changes must update Zero schema, queries, and mutators

---

## 2. Phase 1: Data Model & Schema Changes

### 2.1 Update Thread Schema

**File:** `src/db/schema.ts`

Add three new columns to the `threads` table:

```typescript
// Add to threads table definition (line ~24-44)
export const threads = pgTable(
  "threads",
  {
    // ... existing columns ...

    // NEW: Link thread to a task
    task_id: text("task_id").references(() => tasks.id, { onDelete: "set null" }),

    // NEW: Waiting state fields
    waiting_reason: text("waiting_reason"),
    waiting_since: timestamp("waiting_since", { mode: "string" }),
    waiting_type: text("waiting_type"), // 'question' | 'approval' | 'manual'
  },
  (table) => ({
    statusIdx: index("idx_threads_status").on(table.status),
    // NEW: Index for task lookups
    taskIdIdx: index("idx_threads_task_id").on(table.task_id),
  })
);
```

### 2.2 Database Migration

Create migration file: `migrations/0007_add_thread_task_relationship.sql`

```sql
-- Add task relationship to threads
ALTER TABLE threads ADD COLUMN task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL;

-- Add waiting state fields
ALTER TABLE threads ADD COLUMN waiting_reason TEXT;
ALTER TABLE threads ADD COLUMN waiting_since TEXT;
ALTER TABLE threads ADD COLUMN waiting_type TEXT;

-- Add index for task lookups
CREATE INDEX idx_threads_task_id ON threads(task_id);
```

### 2.3 Update Thread Type Definition

**File:** `src/types/thread.ts`

```typescript
// Update ThreadStatus to include 'waiting'
export type ThreadStatus = "active" | "waiting" | "archived" | "resolved";

// Add new type for waiting reason
export type ThreadWaitingType = "question" | "approval" | "manual";

// Update Thread interface
export interface Thread {
  id: string;
  title: string;
  preview: string;
  createdAt: Date;
  updatedAt: Date;
  status: ThreadStatus;
  messageCount: number;
  // NEW
  taskId?: string;
  waitingReason?: string;
  waitingSince?: Date;
  waitingType?: ThreadWaitingType;
}

// NEW: Task execution state (computed from threads)
export type TaskExecutionState = "idle" | "active" | "blocked";
```

---

## 3. Phase 2: Zero Store Updates

### 3.1 Update Zero Schema

**File:** `src/store/zero-schema.ts`

The Zero schema is auto-generated from Drizzle. After adding columns to `schema.ts`, regenerate the Zero schema. The new columns should appear as:

```typescript
// These will be auto-generated, but verify they appear:
task_id: { type: 'string', optional: true },
waiting_reason: { type: 'string', optional: true },
waiting_since: { type: 'number', optional: true },  // timestamp as epoch
waiting_type: { type: 'string', optional: true },
```

### 3.2 Add New Queries

**File:** `src/store/zero-queries.ts`

Add to `threadQueries`:

```typescript
/**
 * Get all threads for a specific task
 */
byTaskId: defineQuery(
  z.object({ taskId: z.string() }),
  ({ args: { taskId } }) =>
    zql.threads
      .where("task_id", taskId)
      .orderBy("updated_at", "desc"),
),

/**
 * Get threads for a task with a specific status
 */
byTaskAndStatus: defineQuery(
  z.object({ taskId: z.string(), status: z.string() }),
  ({ args: { taskId, status } }) =>
    zql.threads
      .where(({ cmp, and }) =>
        and(cmp("task_id", taskId), cmp("status", status))
      )
      .orderBy("updated_at", "desc"),
),

/**
 * Get all waiting threads (for orchestrator triage)
 */
waiting: defineQuery(() =>
  zql.threads
    .where("status", "waiting")
    .orderBy("waiting_since", "asc"),
),

/**
 * Get all threads with active work (for orchestrator)
 * Includes 'active' and 'waiting' threads
 */
withActiveWork: defineQuery(() =>
  zql.threads
    .where(({ cmp, or }) =>
      or(cmp("status", "active"), cmp("status", "waiting"))
    )
    .orderBy("updated_at", "desc"),
),

/**
 * Get threads by multiple task IDs (batch query for orchestrator)
 */
byTaskIds: defineQuery(
  z.object({ taskIds: z.array(z.string()) }),
  ({ args: { taskIds } }) =>
    zql.threads.where(({ cmp, or }) => {
      if (taskIds.length === 0) {
        return cmp("task_id", "__none__");
      }
      if (taskIds.length === 1) {
        return cmp("task_id", taskIds[0]);
      }
      const conditions = taskIds.map((id) => cmp("task_id", id));
      return or(...conditions);
    })
    .orderBy("task_id", "asc")
    .orderBy("updated_at", "desc"),
),
```

### 3.3 Add New Mutators

**File:** `src/store/zero-mutators.ts`

Add to `threadMutators`:

```typescript
/**
 * Set thread to waiting state
 */
setWaiting: defineMutator(
  z.object({
    id: z.string(),
    waitingReason: z.string(),
    waitingType: z.enum(["question", "approval", "manual"]),
    timestamp: z.number(),
  }),
  async ({ tx, args }) => {
    await tx.mutate.threads.update({
      id: args.id,
      status: "waiting",
      waiting_reason: args.waitingReason,
      waiting_type: args.waitingType,
      waiting_since: args.timestamp,
      updated_at: args.timestamp,
    });
  },
),

/**
 * Resume thread from waiting state
 */
resumeFromWaiting: defineMutator(
  z.object({
    id: z.string(),
    timestamp: z.number(),
  }),
  async ({ tx, args }) => {
    await tx.mutate.threads.update({
      id: args.id,
      status: "active",
      waiting_reason: null,
      waiting_type: null,
      waiting_since: null,
      updated_at: args.timestamp,
    });
  },
),

/**
 * Link thread to a task
 */
linkToTask: defineMutator(
  z.object({
    id: z.string(),
    taskId: z.string(),
    timestamp: z.number(),
  }),
  async ({ tx, args }) => {
    await tx.mutate.threads.update({
      id: args.id,
      task_id: args.taskId,
      updated_at: args.timestamp,
    });
  },
),

/**
 * Unlink thread from task
 */
unlinkFromTask: defineMutator(
  z.object({
    id: z.string(),
    timestamp: z.number(),
  }),
  async ({ tx, args }) => {
    await tx.mutate.threads.update({
      id: args.id,
      task_id: null,
      updated_at: args.timestamp,
    });
  },
),

/**
 * Create thread linked to a task
 */
createForTask: defineMutator(
  z.object({
    id: z.string(),
    taskId: z.string(),
    title: z.string().optional(),
    source_type: z.string(),
    timestamp: z.number(),
  }),
  async ({ tx, args }) => {
    await tx.mutate.threads.insert({
      id: args.id,
      task_id: args.taskId,
      title: args.title,
      status: "active",
      source_type: args.source_type,
      created_at: args.timestamp,
      updated_at: args.timestamp,
    });
  },
),
```

---

## 4. Phase 3: Hooks & Utilities

### 4.1 Create useThreadsByTask Hook

**File:** `src/hooks/use-threads-by-task.ts`

```typescript
/**
 * Hook to get all threads for a specific task
 * Returns threads grouped by status for easy display
 */

import { useMemo } from "react";
import { queries, useQuery, useZero, mutators } from "@/store/zero";
import { generateId } from "@/lib/hub-client";
import type { Thread, ThreadStatus } from "@/types/thread";

interface UseThreadsByTaskResult {
  threads: Thread[];
  activeThreads: Thread[];
  waitingThreads: Thread[];
  completedThreads: Thread[];
  createThread: (title: string, initialPrompt?: string) => Promise<Thread>;
  setThreadWaiting: (threadId: string, reason: string, type: "question" | "approval" | "manual") => Promise<void>;
  resumeThread: (threadId: string) => Promise<void>;
  isLoading: boolean;
}

export function useThreadsByTask(taskId: string): UseThreadsByTaskResult {
  const zero = useZero();
  const [threadRows] = useQuery(queries.threads.byTaskId({ taskId }));

  // Convert Zero rows to Thread objects
  const threads = useMemo(() => {
    return threadRows.map((row) => ({
      id: row.id,
      title: row.title || "Untitled Thread",
      preview: "",
      status: (row.status ?? "active") as ThreadStatus,
      messageCount: 0, // Will be populated separately if needed
      createdAt: new Date(row.created_at ?? 0),
      updatedAt: new Date(row.updated_at ?? 0),
      taskId: row.task_id ?? undefined,
      waitingReason: row.waiting_reason ?? undefined,
      waitingSince: row.waiting_since ? new Date(row.waiting_since) : undefined,
      waitingType: row.waiting_type as Thread["waitingType"],
    }));
  }, [threadRows]);

  // Group threads by status
  const activeThreads = useMemo(
    () => threads.filter((t) => t.status === "active"),
    [threads]
  );

  const waitingThreads = useMemo(
    () => threads.filter((t) => t.status === "waiting"),
    [threads]
  );

  const completedThreads = useMemo(
    () => threads.filter((t) => t.status === "resolved" || t.status === "archived"),
    [threads]
  );

  const createThread = async (title: string, initialPrompt?: string): Promise<Thread> => {
    const id = generateId("thread");
    const timestamp = Date.now();

    await zero.mutate(
      mutators.threads.createForTask({
        id,
        taskId,
        title,
        source_type: "user",
        timestamp,
      })
    );

    // Return the created thread
    return {
      id,
      title,
      preview: "",
      status: "active",
      messageCount: 0,
      createdAt: new Date(timestamp),
      updatedAt: new Date(timestamp),
      taskId,
    };
  };

  const setThreadWaiting = async (
    threadId: string,
    reason: string,
    type: "question" | "approval" | "manual"
  ) => {
    await zero.mutate(
      mutators.threads.setWaiting({
        id: threadId,
        waitingReason: reason,
        waitingType: type,
        timestamp: Date.now(),
      })
    );
  };

  const resumeThread = async (threadId: string) => {
    await zero.mutate(
      mutators.threads.resumeFromWaiting({
        id: threadId,
        timestamp: Date.now(),
      })
    );
  };

  return {
    threads,
    activeThreads,
    waitingThreads,
    completedThreads,
    createThread,
    setThreadWaiting,
    resumeThread,
    isLoading: false,
  };
}
```

### 4.2 Create useTaskExecutionState Hook

**File:** `src/hooks/use-task-execution-state.ts`

```typescript
/**
 * Hook to compute a task's execution state from its threads
 *
 * Execution states:
 * - idle: No threads, or all threads completed
 * - active: At least one thread is active
 * - blocked: No active threads, at least one waiting
 */

import { useMemo } from "react";
import type { Thread, TaskExecutionState } from "@/types/thread";

export function getTaskExecutionState(threads: Thread[]): TaskExecutionState {
  if (threads.length === 0) return "idle";

  const hasActive = threads.some((t) => t.status === "active");
  const hasWaiting = threads.some((t) => t.status === "waiting");
  const allCompleted = threads.every(
    (t) => t.status === "resolved" || t.status === "archived"
  );

  if (hasActive) return "active";
  if (hasWaiting) return "blocked";
  if (allCompleted) return "idle";

  return "idle";
}

export function useTaskExecutionState(threads: Thread[]): TaskExecutionState {
  return useMemo(() => getTaskExecutionState(threads), [threads]);
}

/**
 * Get thread counts for display
 */
export function getThreadCounts(threads: Thread[]) {
  return {
    active: threads.filter((t) => t.status === "active").length,
    waiting: threads.filter((t) => t.status === "waiting").length,
    completed: threads.filter(
      (t) => t.status === "resolved" || t.status === "archived"
    ).length,
    total: threads.length,
  };
}
```

### 4.3 Create useOrchestratorData Hook

**File:** `src/hooks/use-orchestrator-data.ts`

```typescript
/**
 * Hook to get all data needed for the Orchestrator view
 * Fetches tasks with "today" status and all their threads in batch
 */

import { useMemo } from "react";
import { queries, useQuery } from "@/store/zero";
import { getTaskExecutionState, getThreadCounts } from "./use-task-execution-state";
import type { Task } from "@/types/task";
import type { Thread, TaskExecutionState } from "@/types/thread";

interface TaskWithExecution extends Task {
  executionState: TaskExecutionState;
  threads: Thread[];
  threadCounts: ReturnType<typeof getThreadCounts>;
}

interface OrchestratorData {
  blockedTasks: TaskWithExecution[];
  activeTasks: TaskWithExecution[];
  idleTasks: TaskWithExecution[];
  allWaitingThreads: Thread[];
  waitingThreadCount: number;
}

export function useOrchestratorData(): OrchestratorData {
  // Get all "today" tasks
  const [taskRows] = useQuery(queries.tasks.today());

  // Get task IDs for batch thread query
  const taskIds = useMemo(() => taskRows.map((t) => t.id), [taskRows]);

  // Batch fetch all threads for all tasks
  const [threadRows] = useQuery(queries.threads.byTaskIds({ taskIds }));

  // Convert and group data
  const data = useMemo(() => {
    // Convert thread rows to Thread objects
    const threadsMap = new Map<string, Thread[]>();

    for (const row of threadRows) {
      if (!row.task_id) continue;

      const thread: Thread = {
        id: row.id,
        title: row.title || "Untitled Thread",
        preview: "",
        status: (row.status ?? "active") as Thread["status"],
        messageCount: 0,
        createdAt: new Date(row.created_at ?? 0),
        updatedAt: new Date(row.updated_at ?? 0),
        taskId: row.task_id ?? undefined,
        waitingReason: row.waiting_reason ?? undefined,
        waitingSince: row.waiting_since ? new Date(row.waiting_since) : undefined,
        waitingType: row.waiting_type as Thread["waitingType"],
      };

      const existing = threadsMap.get(row.task_id) || [];
      existing.push(thread);
      threadsMap.set(row.task_id, existing);
    }

    // Convert task rows to TaskWithExecution
    const tasksWithExecution: TaskWithExecution[] = taskRows.map((row) => {
      const threads = threadsMap.get(row.id) || [];
      const task: Task = {
        id: row.id,
        title: row.title,
        description: row.description ?? undefined,
        dueDate: row.due_at ? new Date(row.due_at) : undefined,
        scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : undefined,
        priority: row.priority === 3 ? "high" : row.priority === 2 ? "medium" : "low",
        status: (row.status ?? "today") as Task["status"],
        tags: Array.isArray(row.tags) ? row.tags : [],
        agentActionable: row.agent_actionable === 1,
        completed: row.status === "done",
        completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
        createdAt: new Date(row.created_at ?? 0),
        sortOrder: row.sort_order,
      };

      return {
        ...task,
        executionState: getTaskExecutionState(threads),
        threads,
        threadCounts: getThreadCounts(threads),
      };
    });

    // Group by execution state
    const blocked = tasksWithExecution.filter((t) => t.executionState === "blocked");
    const active = tasksWithExecution.filter((t) => t.executionState === "active");
    const idle = tasksWithExecution.filter((t) => t.executionState === "idle");

    // Collect all waiting threads
    const allWaiting: Thread[] = [];
    for (const task of tasksWithExecution) {
      for (const thread of task.threads) {
        if (thread.status === "waiting") {
          allWaiting.push(thread);
        }
      }
    }

    return {
      blockedTasks: blocked,
      activeTasks: active,
      idleTasks: idle,
      allWaitingThreads: allWaiting,
      waitingThreadCount: allWaiting.length,
    };
  }, [taskRows, threadRows]);

  return data;
}
```

---

## 5. Phase 4: Focus Mode Implementation

### 5.1 Create Focus Mode Route

**File:** `src/routes/focus/$taskId.tsx`

```typescript
/**
 * /focus/$taskId - Focus Mode for deep work on a single task
 *
 * Layout:
 * - Left sidebar: Task info (title, due date, priority, tags, notes)
 * - Main area: Thread grid showing all threads for this task
 * - Bottom: Selected thread expanded with conversation view
 *
 * Features:
 * - Multiple AI threads per task
 * - Inline thread expansion
 * - Thread status indicators (active/waiting/completed)
 * - New thread creation
 */

import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, useCallback } from "react";
import { ArrowLeft, Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queries, useQuery, useZero, mutators } from "@/store/zero";
import { useThreadsByTask } from "@/hooks/use-threads-by-task";
import { FocusLayout } from "@/components/focus/FocusLayout";
import { TaskInfoSidebar } from "@/components/focus/TaskInfoSidebar";
import { ThreadGrid } from "@/components/focus/ThreadGrid";
import { ThreadPanel } from "@/components/focus/ThreadPanel";
import { NewThreadModal } from "@/components/focus/NewThreadModal";
import type { Task } from "@/types/task";

export const Route = createFileRoute("/focus/$taskId")({
  component: FocusMode,
  ssr: false,
  loader: async ({ context, params }) => {
    const { taskId } = params;
    // Preload task and its threads
    context.zero?.run(queries.tasks.byId({ id: taskId }));
    context.zero?.run(queries.threads.byTaskId({ taskId }));
  },
});

function FocusMode() {
  const { taskId } = Route.useParams();
  const zero = useZero();

  // Task data
  const [taskRows] = useQuery(queries.tasks.byId({ id: taskId }));
  const taskRow = taskRows[0];

  // Thread data
  const {
    threads,
    activeThreads,
    waitingThreads,
    completedThreads,
    createThread,
    resumeThread,
  } = useThreadsByTask(taskId);

  // UI state
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [showNewThreadModal, setShowNewThreadModal] = useState(false);

  // Convert task row to Task type
  const task: Task | null = useMemo(() => {
    if (!taskRow) return null;
    return {
      id: taskRow.id,
      title: taskRow.title,
      description: taskRow.description ?? undefined,
      dueDate: taskRow.due_at ? new Date(taskRow.due_at) : undefined,
      scheduledAt: taskRow.scheduled_at ? new Date(taskRow.scheduled_at) : undefined,
      priority: taskRow.priority === 3 ? "high" : taskRow.priority === 2 ? "medium" : "low",
      status: (taskRow.status ?? "today") as Task["status"],
      tags: Array.isArray(taskRow.tags) ? taskRow.tags : [],
      agentActionable: taskRow.agent_actionable === 1,
      completed: taskRow.status === "done",
      completedAt: taskRow.completed_at ? new Date(taskRow.completed_at) : undefined,
      createdAt: new Date(taskRow.created_at ?? 0),
      sortOrder: taskRow.sort_order,
    };
  }, [taskRow]);

  const selectedThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) ?? null,
    [threads, selectedThreadId]
  );

  const handleCreateThread = useCallback(async (title: string, initialPrompt?: string) => {
    const thread = await createThread(title, initialPrompt);
    setSelectedThreadId(thread.id);
    setShowNewThreadModal(false);
    // TODO: If initialPrompt provided, send first message
  }, [createThread]);

  const handleMarkTaskDone = useCallback(async () => {
    await zero.mutate(
      mutators.tasks.moveToStatus({
        id: taskId,
        status: "done",
        timestamp: Date.now(),
      })
    );
  }, [taskId, zero]);

  if (!task) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-muted-foreground">Task not found</p>
      </div>
    );
  }

  return (
    <FocusLayout
      header={
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-3">
            <Link to="/tasks" search={{ view: "today" }}>
              <Button variant="ghost" size="icon">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <h1 className="text-lg font-semibold truncate max-w-md">
              {task.title}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowNewThreadModal(true)}>
              <Plus className="h-4 w-4 mr-1" />
              New Thread
            </Button>
            <Button variant="default" size="sm" onClick={handleMarkTaskDone}>
              <Check className="h-4 w-4 mr-1" />
              Done
            </Button>
          </div>
        </div>
      }
      sidebar={<TaskInfoSidebar task={task} />}
      main={
        <ThreadGrid
          threads={threads}
          activeThreads={activeThreads}
          waitingThreads={waitingThreads}
          completedThreads={completedThreads}
          selectedThreadId={selectedThreadId}
          onSelectThread={setSelectedThreadId}
        />
      }
      panel={
        selectedThread && (
          <ThreadPanel
            thread={selectedThread}
            taskId={taskId}
            onClose={() => setSelectedThreadId(null)}
            onResume={resumeThread}
          />
        )
      }
    />

    {showNewThreadModal && (
      <NewThreadModal
        open={showNewThreadModal}
        onOpenChange={setShowNewThreadModal}
        onCreateThread={handleCreateThread}
        taskTitle={task.title}
      />
    )}
  );
}
```

### 5.2 Focus Mode Components

Create the following component files:

#### `src/components/focus/FocusLayout.tsx`

Main layout wrapper with sidebar, main area, and expandable panel.

```typescript
/**
 * FocusLayout - Main layout structure for Focus Mode
 *
 * Structure:
 * - Header (full width)
 * - Sidebar (left, 280px)
 * - Main content (center, flexible)
 * - Panel (bottom, expandable for thread conversation)
 */

import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface FocusLayoutProps {
  header: ReactNode;
  sidebar: ReactNode;
  main: ReactNode;
  panel?: ReactNode;
}

export function FocusLayout({ header, sidebar, main, panel }: FocusLayoutProps) {
  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      {header}

      {/* Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar */}
        <div className="w-72 border-r flex-shrink-0 overflow-y-auto">
          {sidebar}
        </div>

        {/* Main + Panel */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Main area */}
          <div className={cn(
            "flex-1 overflow-y-auto",
            panel && "flex-none h-1/2"
          )}>
            {main}
          </div>

          {/* Expandable panel */}
          {panel && (
            <div className="flex-1 border-t overflow-hidden">
              {panel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

#### `src/components/focus/TaskInfoSidebar.tsx`

Task details panel showing metadata.

```typescript
/**
 * TaskInfoSidebar - Shows task metadata in Focus Mode
 */

import { format } from "date-fns";
import { Calendar, Flag, Tag, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

interface TaskInfoSidebarProps {
  task: Task;
}

const priorityConfig = {
  high: { label: "High", color: "text-red-500" },
  medium: { label: "Medium", color: "text-yellow-500" },
  low: { label: "Low", color: "text-green-500" },
};

export function TaskInfoSidebar({ task }: TaskInfoSidebarProps) {
  const priority = priorityConfig[task.priority];

  return (
    <div className="p-4 space-y-6">
      {/* Task Title */}
      <div>
        <h2 className="font-semibold text-lg">{task.title}</h2>
        {task.description && (
          <p className="text-sm text-muted-foreground mt-1">{task.description}</p>
        )}
      </div>

      {/* Metadata */}
      <div className="space-y-3">
        {/* Due Date */}
        {task.dueDate && (
          <div className="flex items-center gap-2 text-sm">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <span>Due {format(task.dueDate, "MMM d, yyyy")}</span>
          </div>
        )}

        {/* Priority */}
        <div className="flex items-center gap-2 text-sm">
          <Flag className={cn("h-4 w-4", priority.color)} />
          <span>{priority.label} Priority</span>
        </div>

        {/* Tags */}
        {task.tags.length > 0 && (
          <div className="flex items-start gap-2 text-sm">
            <Tag className="h-4 w-4 text-muted-foreground mt-0.5" />
            <div className="flex flex-wrap gap-1">
              {task.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="text-xs">
                  {tag}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* Agent actionable */}
        {task.agentActionable && (
          <div className="flex items-center gap-2 text-sm">
            <FileText className="h-4 w-4 text-primary" />
            <span className="text-primary">Agent Actionable</span>
          </div>
        )}
      </div>

      {/* Notes Section (placeholder for Obsidian integration) */}
      <div className="pt-4 border-t">
        <h3 className="text-sm font-medium mb-2 text-muted-foreground">Notes</h3>
        <p className="text-sm text-muted-foreground italic">
          Obsidian note preview coming soon...
        </p>
      </div>
    </div>
  );
}
```

#### `src/components/focus/ThreadGrid.tsx`

Grid of thread cards showing all threads for a task.

```typescript
/**
 * ThreadGrid - Displays threads in a grid layout with status grouping
 */

import { cn } from "@/lib/utils";
import { ThreadCard } from "./ThreadCard";
import type { Thread } from "@/types/thread";

interface ThreadGridProps {
  threads: Thread[];
  activeThreads: Thread[];
  waitingThreads: Thread[];
  completedThreads: Thread[];
  selectedThreadId: string | null;
  onSelectThread: (id: string | null) => void;
}

export function ThreadGrid({
  threads,
  activeThreads,
  waitingThreads,
  completedThreads,
  selectedThreadId,
  onSelectThread,
}: ThreadGridProps) {
  if (threads.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <p className="text-muted-foreground mb-2">No threads yet</p>
          <p className="text-sm text-muted-foreground">
            Click "New Thread" to start working on this task with AI assistance
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-6">
      {/* Waiting threads first (need attention) */}
      {waitingThreads.length > 0 && (
        <ThreadSection
          title="Needs Input"
          threads={waitingThreads}
          selectedThreadId={selectedThreadId}
          onSelectThread={onSelectThread}
          variant="warning"
        />
      )}

      {/* Active threads */}
      {activeThreads.length > 0 && (
        <ThreadSection
          title="Active"
          threads={activeThreads}
          selectedThreadId={selectedThreadId}
          onSelectThread={onSelectThread}
        />
      )}

      {/* Completed threads */}
      {completedThreads.length > 0 && (
        <ThreadSection
          title="Completed"
          threads={completedThreads}
          selectedThreadId={selectedThreadId}
          onSelectThread={onSelectThread}
          variant="muted"
        />
      )}
    </div>
  );
}

interface ThreadSectionProps {
  title: string;
  threads: Thread[];
  selectedThreadId: string | null;
  onSelectThread: (id: string | null) => void;
  variant?: "default" | "warning" | "muted";
}

function ThreadSection({
  title,
  threads,
  selectedThreadId,
  onSelectThread,
  variant = "default",
}: ThreadSectionProps) {
  return (
    <div>
      <h3 className={cn(
        "text-sm font-medium mb-3",
        variant === "warning" && "text-orange-600 dark:text-orange-400",
        variant === "muted" && "text-muted-foreground"
      )}>
        {title} ({threads.length})
      </h3>
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {threads.map((thread) => (
          <ThreadCard
            key={thread.id}
            thread={thread}
            isSelected={thread.id === selectedThreadId}
            onClick={() => onSelectThread(thread.id === selectedThreadId ? null : thread.id)}
          />
        ))}
      </div>
    </div>
  );
}
```

#### `src/components/focus/ThreadCard.tsx`

Individual thread card with status indicator.

```typescript
/**
 * ThreadCard - Clickable card showing thread status
 */

import { Loader2, Pause, CheckCircle, AlertCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Thread } from "@/types/thread";

interface ThreadCardProps {
  thread: Thread;
  isSelected: boolean;
  onClick: () => void;
}

const statusConfig = {
  active: {
    icon: Loader2,
    iconClass: "text-blue-500 animate-spin",
    cardClass: "border-blue-200 dark:border-blue-900",
  },
  waiting: {
    icon: Pause,
    iconClass: "text-orange-500",
    cardClass: "border-orange-200 dark:border-orange-900",
  },
  resolved: {
    icon: CheckCircle,
    iconClass: "text-green-500",
    cardClass: "border-green-200/50 dark:border-green-900/50",
  },
  archived: {
    icon: CheckCircle,
    iconClass: "text-muted-foreground",
    cardClass: "opacity-60",
  },
};

export function ThreadCard({ thread, isSelected, onClick }: ThreadCardProps) {
  const config = statusConfig[thread.status] || statusConfig.active;
  const Icon = config.icon;

  return (
    <Card
      className={cn(
        "p-3 cursor-pointer transition-all hover:shadow-md",
        config.cardClass,
        isSelected && "ring-2 ring-primary shadow-md"
      )}
      onClick={onClick}
    >
      <div className="flex items-start gap-2">
        <Icon className={cn("h-4 w-4 mt-0.5 flex-shrink-0", config.iconClass)} />
        <div className="flex-1 min-w-0">
          <h4 className="font-medium text-sm truncate">{thread.title}</h4>

          {thread.status === "waiting" && thread.waitingReason && (
            <p className="text-xs text-orange-600 dark:text-orange-400 mt-1 line-clamp-2">
              {thread.waitingReason}
            </p>
          )}

          <p className="text-xs text-muted-foreground mt-1">
            {formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
          </p>
        </div>
      </div>
    </Card>
  );
}
```

#### `src/components/focus/ThreadPanel.tsx`

Expandable panel showing full thread conversation.

```typescript
/**
 * ThreadPanel - Full conversation view for a selected thread
 * Integrates with existing ConversationView components
 */

import { useMemo, useCallback } from "react";
import { X, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConversationView } from "@/components/chat/ConversationView";
import { queries, useQuery, useZero, mutators } from "@/store/zero";
import { generateId, triggerRun } from "@/lib/hub-client";
import type { Thread } from "@/types/thread";

interface ThreadPanelProps {
  thread: Thread;
  taskId: string;
  onClose: () => void;
  onResume: (threadId: string) => Promise<void>;
}

export function ThreadPanel({ thread, taskId, onClose, onResume }: ThreadPanelProps) {
  const zero = useZero();

  // Fetch messages for this thread
  const [messageRows] = useQuery(queries.messages.byThread({ threadId: thread.id }));

  // Fetch message parts (batch query)
  const messageIds = useMemo(() => messageRows.map((m) => m.id), [messageRows]);
  const [allParts] = useQuery(queries.messageParts.byMessages({ messageIds }));

  // Group parts by message ID
  const partsByMessageId = useMemo(() => {
    const map = new Map<string, typeof allParts>();
    for (const part of allParts || []) {
      const existing = map.get(part.message_id) || [];
      existing.push(part);
      map.set(part.message_id, existing);
    }
    return map;
  }, [allParts]);

  // Check if streaming
  const isStreaming = useMemo(() => {
    return messageRows.some((row) => row.role === "assistant" && row.status === "streaming");
  }, [messageRows]);

  // Convert thread row format to Thread type expected by ConversationView
  const threadForView = useMemo(() => ({
    id: thread.id,
    title: thread.title,
    status: thread.status as "active" | "archived" | "resolved",
    preview: "",
    messageCount: messageRows.length,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
  }), [thread, messageRows.length]);

  const handleSendMessage = useCallback(async (content: string) => {
    // If thread was waiting, resume it first
    if (thread.status === "waiting") {
      await onResume(thread.id);
    }

    const userMessageId = generateId("msg");
    const assistantMessageId = generateId("msg");
    const userPartId = generateId("part");
    const timestamp = Date.now();

    await zero.mutate(
      mutators.messages.send({
        threadId: thread.id,
        content,
        userMessageId,
        assistantMessageId,
        userPartId,
        timestamp,
      })
    );

    try {
      await triggerRun(thread.id, {
        assistantMessageId,
        userMessageId,
        userPartId,
        userContent: content,
        timestamp,
      });
    } catch (error) {
      console.error("Failed to trigger AI run:", error);
    }
  }, [thread, zero, onResume]);

  const handleResumeThread = useCallback(() => {
    onResume(thread.id);
  }, [thread.id, onResume]);

  return (
    <div className="h-full flex flex-col">
      {/* Panel header */}
      <div className="flex items-center justify-between px-4 py-2 border-b bg-muted/30">
        <div className="flex items-center gap-2">
          <h3 className="font-medium">{thread.title}</h3>
          {thread.status === "waiting" && (
            <Badge variant="outline" className="text-orange-600 border-orange-300">
              Waiting
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          {thread.status === "waiting" && (
            <Button variant="outline" size="sm" onClick={handleResumeThread}>
              <Play className="h-3 w-3 mr-1" />
              Resume
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Waiting reason banner */}
      {thread.status === "waiting" && thread.waitingReason && (
        <div className="px-4 py-2 bg-orange-50 dark:bg-orange-950/30 border-b border-orange-200 dark:border-orange-900">
          <p className="text-sm text-orange-700 dark:text-orange-300">
            <strong>Waiting for:</strong> {thread.waitingReason}
          </p>
        </div>
      )}

      {/* Conversation */}
      <div className="flex-1 overflow-hidden">
        <ConversationView
          thread={threadForView}
          messages={messageRows}
          partsByMessageId={partsByMessageId}
          onSendMessage={handleSendMessage}
          isStreaming={isStreaming}
          compact // Add compact prop for panel mode
        />
      </div>
    </div>
  );
}
```

#### `src/components/focus/NewThreadModal.tsx`

Modal for creating new threads.

```typescript
/**
 * NewThreadModal - Create a new thread for a task
 */

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

interface NewThreadModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateThread: (title: string, initialPrompt?: string) => Promise<void>;
  taskTitle: string;
}

export function NewThreadModal({
  open,
  onOpenChange,
  onCreateThread,
  taskTitle,
}: NewThreadModalProps) {
  const [title, setTitle] = useState("");
  const [initialPrompt, setInitialPrompt] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setIsCreating(true);
    try {
      await onCreateThread(title.trim(), initialPrompt.trim() || undefined);
      setTitle("");
      setInitialPrompt("");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Thread</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Thread Title</Label>
            <Input
              id="title"
              placeholder={`e.g., "Research options" for ${taskTitle}`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="prompt">Initial Message (optional)</Label>
            <Textarea
              id="prompt"
              placeholder="Start the conversation with the AI..."
              value={initialPrompt}
              onChange={(e) => setInitialPrompt(e.target.value)}
              rows={3}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim() || isCreating}>
              {isCreating ? "Creating..." : "Create Thread"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
```

---

## 6. Phase 5: Orchestrator Mode Implementation

### 6.1 Create Orchestrator Route

**File:** `src/routes/orchestrate.tsx`

```typescript
/**
 * /orchestrate - Orchestrator Mode for managing multiple tasks and threads
 *
 * Layout:
 * - Attention banner showing threads needing input
 * - Kanban board with three columns: Blocked, Active, Idle
 * - Task cards showing thread status counts
 * - Inline response for waiting threads
 */

import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useOrchestratorData } from "@/hooks/use-orchestrator-data";
import { OrchestratorLayout } from "@/components/orchestrator/OrchestratorLayout";
import { AttentionBanner } from "@/components/orchestrator/AttentionBanner";
import { TaskColumn } from "@/components/orchestrator/TaskColumn";
import { TriageQueue } from "@/components/orchestrator/TriageQueue";
import { queries } from "@/store/zero";

export const Route = createFileRoute("/orchestrate")({
  component: OrchestratorMode,
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    triage: search.triage === true || search.triage === "true",
  }),
  loader: async ({ context }) => {
    // Preload today's tasks and threads
    context.zero?.run(queries.tasks.today());
    context.zero?.run(queries.threads.withActiveWork());
  },
});

function OrchestratorMode() {
  const { triage } = Route.useSearch();
  const {
    blockedTasks,
    activeTasks,
    idleTasks,
    allWaitingThreads,
    waitingThreadCount,
  } = useOrchestratorData();

  // Show triage queue if ?triage=true
  if (triage && waitingThreadCount > 0) {
    return (
      <TriageQueue
        threads={allWaitingThreads}
        onClose={() => {
          // Navigate back to orchestrator without triage param
          window.history.pushState({}, "", "/orchestrate");
        }}
      />
    );
  }

  return (
    <OrchestratorLayout
      header={
        <div className="px-6 py-4 border-b">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold">Orchestrator</h1>
            <div className="flex items-center gap-2">
              {/* View toggle placeholder */}
            </div>
          </div>
        </div>
      }
      banner={
        waitingThreadCount > 0 && (
          <AttentionBanner count={waitingThreadCount} />
        )
      }
      content={
        <div className="flex gap-6 p-6 h-full overflow-x-auto">
          <TaskColumn
            title="Blocked"
            tasks={blockedTasks}
            variant="warning"
            emptyMessage="No blocked tasks"
          />
          <TaskColumn
            title="Active"
            tasks={activeTasks}
            variant="default"
            emptyMessage="No active tasks"
          />
          <TaskColumn
            title="Idle"
            tasks={idleTasks}
            variant="muted"
            emptyMessage="No idle tasks"
          />
        </div>
      }
    />
  );
}
```

### 6.2 Orchestrator Components

Create the following component files:

#### `src/components/orchestrator/OrchestratorLayout.tsx`

```typescript
/**
 * OrchestratorLayout - Main layout for Orchestrator Mode
 */

import type { ReactNode } from "react";

interface OrchestratorLayoutProps {
  header: ReactNode;
  banner?: ReactNode;
  content: ReactNode;
}

export function OrchestratorLayout({ header, banner, content }: OrchestratorLayoutProps) {
  return (
    <div className="h-screen flex flex-col bg-background">
      {header}
      {banner}
      <div className="flex-1 overflow-hidden">
        {content}
      </div>
    </div>
  );
}
```

#### `src/components/orchestrator/AttentionBanner.tsx`

```typescript
/**
 * AttentionBanner - Shows count of threads needing input
 */

import { Link } from "@tanstack/react-router";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AttentionBannerProps {
  count: number;
}

export function AttentionBanner({ count }: AttentionBannerProps) {
  return (
    <div className="mx-6 mt-4 p-4 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 rounded-lg flex items-center justify-between">
      <div className="flex items-center gap-3">
        <AlertCircle className="h-5 w-5 text-orange-600" />
        <span className="font-medium text-orange-800 dark:text-orange-200">
          {count} thread{count !== 1 ? "s" : ""} need your input
        </span>
      </div>
      <Link to="/orchestrate" search={{ triage: true }}>
        <Button variant="outline" size="sm" className="border-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/50">
          Triage All
          <ArrowRight className="h-4 w-4 ml-1" />
        </Button>
      </Link>
    </div>
  );
}
```

#### `src/components/orchestrator/TaskColumn.tsx`

```typescript
/**
 * TaskColumn - Kanban column showing tasks by execution state
 */

import { cn } from "@/lib/utils";
import { OrchestratorTaskCard } from "./OrchestratorTaskCard";
import type { Task } from "@/types/task";
import type { Thread, TaskExecutionState } from "@/types/thread";

interface TaskWithExecution extends Task {
  executionState: TaskExecutionState;
  threads: Thread[];
  threadCounts: {
    active: number;
    waiting: number;
    completed: number;
    total: number;
  };
}

interface TaskColumnProps {
  title: string;
  tasks: TaskWithExecution[];
  variant?: "default" | "warning" | "muted";
  emptyMessage: string;
}

const variantStyles = {
  default: {
    header: "text-foreground",
    bg: "bg-muted/30",
  },
  warning: {
    header: "text-orange-600 dark:text-orange-400",
    bg: "bg-orange-50/50 dark:bg-orange-950/20",
  },
  muted: {
    header: "text-muted-foreground",
    bg: "bg-muted/20",
  },
};

export function TaskColumn({ title, tasks, variant = "default", emptyMessage }: TaskColumnProps) {
  const styles = variantStyles[variant];

  return (
    <div className={cn("flex-shrink-0 w-80 rounded-lg", styles.bg)}>
      <div className="p-4 border-b border-border/50">
        <h2 className={cn("font-semibold flex items-center gap-2", styles.header)}>
          {title}
          <span className="text-sm font-normal text-muted-foreground">
            ({tasks.length})
          </span>
        </h2>
      </div>

      <div className="p-3 space-y-3 max-h-[calc(100vh-200px)] overflow-y-auto">
        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            {emptyMessage}
          </p>
        ) : (
          tasks.map((task) => (
            <OrchestratorTaskCard key={task.id} task={task} />
          ))
        )}
      </div>
    </div>
  );
}
```

#### `src/components/orchestrator/OrchestratorTaskCard.tsx`

```typescript
/**
 * OrchestratorTaskCard - Task card with thread status summary
 */

import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Loader2, Pause, CheckCircle, ArrowRight, Play } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";
import type { Thread, TaskExecutionState } from "@/types/thread";

interface TaskWithExecution extends Task {
  executionState: TaskExecutionState;
  threads: Thread[];
  threadCounts: {
    active: number;
    waiting: number;
    completed: number;
    total: number;
  };
}

interface OrchestratorTaskCardProps {
  task: TaskWithExecution;
}

const priorityColors = {
  high: "bg-red-500",
  medium: "bg-yellow-500",
  low: "bg-green-500",
};

export function OrchestratorTaskCard({ task }: OrchestratorTaskCardProps) {
  const { threadCounts, threads } = task;
  const firstWaitingThread = threads.find((t) => t.status === "waiting");

  return (
    <Card className="p-4">
      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        <div className={cn("w-2 h-2 rounded-full mt-2", priorityColors[task.priority])} />
        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-sm truncate">{task.title}</h3>
          {task.dueDate && (
            <p className="text-xs text-muted-foreground">
              Due {format(task.dueDate, "MMM d")}
            </p>
          )}
        </div>
      </div>

      {/* Thread counts */}
      {threadCounts.total > 0 && (
        <div className="flex items-center gap-3 mb-3 text-xs">
          {threadCounts.waiting > 0 && (
            <span className="flex items-center gap-1 text-orange-600">
              <Pause className="h-3 w-3" />
              {threadCounts.waiting}
            </span>
          )}
          {threadCounts.active > 0 && (
            <span className="flex items-center gap-1 text-blue-600">
              <Loader2 className="h-3 w-3 animate-spin" />
              {threadCounts.active}
            </span>
          )}
          {threadCounts.completed > 0 && (
            <span className="flex items-center gap-1 text-green-600">
              <CheckCircle className="h-3 w-3" />
              {threadCounts.completed}
            </span>
          )}
        </div>
      )}

      {/* First waiting thread preview */}
      {firstWaitingThread && firstWaitingThread.waitingReason && (
        <div className="mb-3 p-2 bg-orange-50 dark:bg-orange-950/30 rounded text-xs">
          <p className="font-medium text-orange-700 dark:text-orange-300 truncate">
            {firstWaitingThread.title}:
          </p>
          <p className="text-orange-600 dark:text-orange-400 line-clamp-2">
            "{firstWaitingThread.waitingReason}"
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2">
        {task.executionState === "idle" && threadCounts.total === 0 && (
          <Link to="/focus/$taskId" params={{ taskId: task.id }} className="flex-1">
            <Button variant="outline" size="sm" className="w-full">
              <Play className="h-3 w-3 mr-1" />
              Start
            </Button>
          </Link>
        )}

        {(task.executionState !== "idle" || threadCounts.total > 0) && (
          <Link to="/focus/$taskId" params={{ taskId: task.id }} className="flex-1">
            <Button variant="outline" size="sm" className="w-full">
              Focus
              <ArrowRight className="h-3 w-3 ml-1" />
            </Button>
          </Link>
        )}
      </div>
    </Card>
  );
}
```

---

## 7. Phase 6: Triage Queue

### `src/components/orchestrator/TriageQueue.tsx`

```typescript
/**
 * TriageQueue - Card-by-card processing of waiting threads
 */

import { useState, useMemo, useCallback } from "react";
import { ArrowLeft, ArrowRight, X, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThreadPanel } from "@/components/focus/ThreadPanel";
import { queries, useQuery, useZero, mutators } from "@/store/zero";
import type { Thread } from "@/types/thread";

interface TriageQueueProps {
  threads: Thread[];
  onClose: () => void;
}

export function TriageQueue({ threads, onClose }: TriageQueueProps) {
  const zero = useZero();
  const [currentIndex, setCurrentIndex] = useState(0);

  const currentThread = threads[currentIndex];
  const progress = threads.length > 0 ? currentIndex + 1 : 0;

  const handleNext = useCallback(() => {
    if (currentIndex < threads.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      onClose();
    }
  }, [currentIndex, threads.length, onClose]);

  const handlePrevious = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((i) => i - 1);
    }
  }, [currentIndex]);

  const handleSkip = useCallback(() => {
    handleNext();
  }, [handleNext]);

  const handleResume = useCallback(async (threadId: string) => {
    await zero.mutate(
      mutators.threads.resumeFromWaiting({
        id: threadId,
        timestamp: Date.now(),
      })
    );
    // After responding, move to next
    handleNext();
  }, [zero, handleNext]);

  if (!currentThread) {
    return (
      <div className="h-screen flex items-center justify-center">
        <Card className="p-8 text-center">
          <h2 className="text-xl font-semibold mb-2">All caught up!</h2>
          <p className="text-muted-foreground mb-4">
            No threads need your input right now.
          </p>
          <Button onClick={onClose}>Back to Orchestrator</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={onClose}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-lg font-semibold">
            Triage ({progress} of {threads.length})
          </h1>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Thread info header */}
      <div className="px-6 py-3 bg-muted/30 border-b">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Thread:</span>
          <span className="font-medium">{currentThread.title}</span>
        </div>
      </div>

      {/* Thread panel */}
      <div className="flex-1 overflow-hidden">
        <ThreadPanel
          thread={currentThread}
          taskId={currentThread.taskId || ""}
          onClose={handleSkip}
          onResume={handleResume}
        />
      </div>

      {/* Navigation footer */}
      <div className="flex items-center justify-between px-6 py-4 border-t">
        <Button
          variant="outline"
          onClick={handlePrevious}
          disabled={currentIndex === 0}
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Previous
        </Button>

        {/* Progress dots */}
        <div className="flex items-center gap-1">
          {threads.map((_, idx) => (
            <div
              key={idx}
              className={cn(
                "w-2 h-2 rounded-full",
                idx === currentIndex ? "bg-primary" : "bg-muted"
              )}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleSkip}>
            <SkipForward className="h-4 w-4 mr-1" />
            Skip
          </Button>
          <Button onClick={handleNext}>
            Next
            <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}
```

---

## 8. Phase 7: Integration & Entry Points

### 8.1 Add Focus Button to Task Components

**File:** `src/components/tasks/TodayView.tsx`

Add "Focus" button to task rows:

```typescript
// In SortableTaskRow component, add Focus button
import { Link } from "@tanstack/react-router";
import { Focus } from "lucide-react";

// Add to the actions area (around line 152)
<Link to="/focus/$taskId" params={{ taskId: task.id }}>
  <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100">
    <Focus className="h-3 w-3" />
  </Button>
</Link>
```

### 8.2 Add Navigation Entry Point

**File:** `src/routes/__root.tsx`

Add "Orchestrate" link to navigation:

```typescript
// Find the navigation section and add:
<Link
  to="/orchestrate"
  className={cn(
    "flex items-center gap-2 px-3 py-2 rounded-md hover:bg-accent",
    location.pathname === "/orchestrate" && "bg-accent"
  )}
>
  <Layers className="h-4 w-4" />
  Orchestrate
</Link>
```

### 8.3 Keyboard Shortcuts

**File:** `src/components/CommandPalette.tsx` (or equivalent)

Add commands:

```typescript
{
  id: "focus-mode",
  name: "Focus on task...",
  shortcut: ["Cmd", "Shift", "F"],
  action: () => {
    // Open task picker, then navigate to /focus/$taskId
  },
},
{
  id: "orchestrator",
  name: "Open Orchestrator",
  shortcut: ["Cmd", "Shift", "O"],
  action: () => navigate({ to: "/orchestrate" }),
},
```

---

## 9. File Change Summary

### New Files to Create

```
src/routes/focus/$taskId.tsx
src/routes/orchestrate.tsx

src/components/focus/
  FocusLayout.tsx
  TaskInfoSidebar.tsx
  ThreadGrid.tsx
  ThreadCard.tsx
  ThreadPanel.tsx
  NewThreadModal.tsx

src/components/orchestrator/
  OrchestratorLayout.tsx
  AttentionBanner.tsx
  TaskColumn.tsx
  OrchestratorTaskCard.tsx
  TriageQueue.tsx

src/hooks/
  use-threads-by-task.ts
  use-task-execution-state.ts
  use-orchestrator-data.ts

migrations/
  0007_add_thread_task_relationship.sql
```

### Files to Modify

```
src/db/schema.ts                     # Add task_id, waiting fields to threads
src/store/zero-schema.ts             # Regenerate after schema change
src/store/zero-queries.ts            # Add byTaskId, waiting queries
src/store/zero-mutators.ts           # Add setWaiting, resumeFromWaiting, linkToTask
src/types/thread.ts                  # Add waiting status, TaskExecutionState
src/components/tasks/TodayView.tsx   # Add Focus button
src/routes/__root.tsx                # Add Orchestrate nav link
src/components/chat/ConversationView.tsx  # Add compact prop support
```

### Dependencies

No new dependencies required. Uses existing:
- `@tanstack/react-router`
- `@rocicorp/zero`
- `date-fns`
- `lucide-react`
- Shadcn UI components

---

## Implementation Order

**Recommended sequence:**

1. **Database & Types** (Day 1)
   - Add columns to schema.ts
   - Run migration
   - Update types/thread.ts

2. **Zero Store** (Day 1-2)
   - Add queries
   - Add mutators
   - Test with existing UI

3. **Hooks** (Day 2)
   - Create use-threads-by-task
   - Create use-task-execution-state
   - Create use-orchestrator-data

4. **Focus Mode** (Day 3-4)
   - Route + layout
   - Task sidebar
   - Thread grid + cards
   - Thread panel integration

5. **Orchestrator Mode** (Day 5-6)
   - Route + layout
   - Kanban columns
   - Task cards
   - Attention banner

6. **Triage Queue** (Day 6-7)
   - Queue component
   - Navigation integration

7. **Integration & Polish** (Day 7-8)
   - Entry points
   - Keyboard shortcuts
   - Testing & fixes

---

## Open Items for Implementation

1. **ConversationView `compact` prop** - Need to check if this exists or add it
2. **Message streaming in ThreadPanel** - Verify SSE integration works in panel context
3. **Obsidian note preview** - Placeholder for now, implement in future phase
4. **Request human input tool** - Needs hub/agent side implementation (out of scope for app)
