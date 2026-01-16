# Focus Mode & Orchestrator Feature Design

**Status:** Draft - Research Complete
**Date:** 2025-01-15

---

## Executive Summary

This document proposes a design for two new execution modes in Remy that help users work on tasks with AI assistance:

1. **Focus Mode** (`/focus/$taskId`) — Deep work on a single task with multiple AI threads
2. **Orchestrator Mode** (`/orchestrate`) — Manage multiple active tasks and their threads simultaneously

These modes address a gap in the current workflow: the existing GTD-style system helps users **decide what to work on** (inbox, triage, today), but provides no support for **actually executing** on tasks with AI assistance.

### Problem Statement

Current workflow stops at task commitment:
```
Inbox → Triage → Today View → ???
                              ↑
                         No execution support
```

Users have tasks committed for "today" but no dedicated interface for:
- Working on a task with AI assistance
- Managing multiple AI threads per task
- Tracking progress across multiple concurrent tasks
- Handling AI threads that need human input

### Proposed Solution

Two cognitive modes inspired by [maker vs. manager schedules](http://paulgraham.com/makersschedule.html):

| Mode | Scope | Mental State | Analogy |
|------|-------|--------------|---------|
| **Focus** | One task, many threads | "I'm working on this one thing" | Pair programming |
| **Orchestrator** | Many tasks, many threads | "I'm managing my portfolio" | Tech lead / PM |

This brings concepts from AI coding orchestrators (like [HumanLayer](https://www.humanlayer.dev/), [Sisyphus Labs](https://sisyphuslabs.ai/)) to personal task management.

---

## Table of Contents

1. [Background & Research](#1-background--research)
2. [Core Concepts](#2-core-concepts)
3. [State Machines](#3-state-machines)
4. [Data Model Changes](#4-data-model-changes)
5. [Focus Mode Design](#5-focus-mode-design)
6. [Orchestrator Mode Design](#6-orchestrator-mode-design)
7. [Thread Lifecycle & Waiting State](#7-thread-lifecycle--waiting-state)
8. [Route Structure](#8-route-structure)
9. [Implementation Plan](#9-implementation-plan)
10. [Open Questions](#10-open-questions)

---

## 1. Background & Research

### Prior Art: Single-Task Focus Systems

| System | Approach | Pros | Cons |
|--------|----------|------|------|
| **Pomodoro** | 25 min work, 5 min break | Simple, creates urgency | Interrupts flow states |
| **Flowtime** | Work until tired, proportional break | Respects flow states | Requires self-awareness |
| **Deep Work** | Extended uninterrupted blocks | Maximum depth | Hard to sustain |
| **Timeboxing** | Fixed time per task | Creates commitment | May not match task needs |

**Decision:** Flowtime-inspired approach. Track elapsed time, suggest (don't force) breaks based on work duration. No rigid intervals.

### Prior Art: AI Agent Orchestration

Research into coding orchestrators revealed common patterns:

| Pattern | Description | Source |
|---------|-------------|--------|
| **Fan-out / Fan-in** | Dispatch to multiple agents, aggregate results | [Google ADK](https://developers.googleblog.com/developers-guide-to-multi-agent-patterns-in-adk/) |
| **Human-in-the-loop** | Pause at checkpoints for human approval | [Microsoft Agent Framework](https://learn.microsoft.com/en-us/azure/architecture/ai-ml/guide/ai-agent-design-patterns) |
| **Checkpoint-based** | Save/resume state across interruptions | [Permit.io](https://www.permit.io/blog/human-in-the-loop-for-ai-agents-best-practices-frameworks-use-cases-and-demo) |
| **Pre-approved tools** | Define allowed actions upfront | Common pattern |

### Key Insight

AI orchestration isn't just for coding. Any complex personal task can benefit:

| Task | Potential Parallel Threads |
|------|---------------------------|
| Plan a trip | Research flights, find hotels, build itinerary, check visa |
| Write a blog post | Research topic, create outline, draft sections, find images |
| Prepare for interview | Research company, prepare stories, practice questions |
| Home renovation | Get quotes, research materials, create timeline, budget |

---

## 2. Core Concepts

### Two Cognitive Modes

```
┌─────────────────────────────────────────────────────────────────────────┐
│                                                                         │
│   Today View                 Focus Mode              Orchestrator Mode  │
│   (What to work on?)         (Deep on one task)      (Manage all work)  │
│                                                                         │
│   ┌─────────────────┐       ┌─────────────────┐     ┌─────────────────┐│
│   │ □ Plan Japan    │       │ PLAN JAPAN TRIP │     │ ACTIVE TASKS    ││
│   │ □ Write blog    │ ───▶  │                 │     │                 ││
│   │ □ Fix auth bug  │       │ Thread 1: ░░░▓  │     │ • Japan (2 🔄)  ││
│   └─────────────────┘       │ Thread 2: ████  │     │ • Blog (1 ⏸)   ││
│                             │ Thread 3: ⏸     │     │ • Auth (3 🔄)   ││
│      "Pick one"             └─────────────────┘     └─────────────────┘│
│                                                                         │
│                                "Go deep"              "Keep moving"     │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Task-Thread Relationship

Tasks can have multiple threads. Each thread is a separate AI conversation working on some aspect of the task.

```
Task: Plan Japan Trip
├── Thread 1: Research flights (active)
├── Thread 2: Find hotels (waiting for input)
├── Thread 3: Check visa requirements (completed)
└── Thread 4: Build itinerary (active)
```

### Execution State (Derived)

A task's execution state is computed from its threads:

| Execution State | Condition |
|-----------------|-----------|
| **idle** | No threads, or all threads completed |
| **active** | At least one thread is `active` |
| **blocked** | No active threads, at least one `waiting` |

---

## 3. State Machines

### Thread Lifecycle

```
                                    ┌─────────────┐
                                    │   CREATED   │
                                    │  (initial)  │
                                    └──────┬──────┘
                                           │
                                           │ start / first message
                                           ▼
                         ┌────────────────────────────────────┐
                         │                                    │
                         │              ACTIVE                │◀─────────┐
                         │         (agent working)            │          │
                         │                                    │          │
                         └───┬──────────────┬─────────────┬───┘          │
                             │              │             │              │
              agent needs    │              │             │  agent       │
              human input    │              │             │  done        │
                             ▼              │             ▼              │
                    ┌─────────────┐         │     ┌─────────────┐       │
                    │   WAITING   │         │     │  COMPLETED  │       │
                    │ (blocked)   │         │     │   (done)    │       │
                    └──────┬──────┘         │     └─────────────┘       │
                           │                │                           │
                           │ human responds │                           │
                           └────────────────┴───────────────────────────┘

                                           │
                                           │ error at any point
                                           ▼
                                    ┌─────────────┐
                                    │    ERROR    │
                                    │  (failed)   │
                                    └─────────────┘
```

**Thread states:**

| State | Meaning | Visual Indicator |
|-------|---------|------------------|
| `active` | Agent is working, no input needed | 🔄 Blue spinner |
| `waiting` | Agent paused, needs human decision | ⏸ Orange/Yellow |
| `completed` | Thread finished successfully | ✓ Green |
| `error` | Something went wrong | ✕ Red |

### Task Execution State (Computed)

```typescript
type TaskExecutionState = 'idle' | 'active' | 'blocked'

function getTaskExecutionState(threads: Thread[]): TaskExecutionState {
  if (threads.length === 0) return 'idle'

  const hasActive = threads.some(t => t.status === 'active')
  const hasWaiting = threads.some(t => t.status === 'waiting')
  const allCompleted = threads.every(t => t.status === 'completed')

  if (hasActive) return 'active'
  if (hasWaiting) return 'blocked'
  if (allCompleted) return 'idle'

  return 'idle'
}
```

### Two Dimensions of Task State

Tasks have two orthogonal state dimensions:

**1. Commitment Status** (existing GTD flow):
```
inbox → today / upcoming / anytime / someday → done / cancelled
```

**2. Execution State** (new, computed from threads):
```
idle ⇄ active ⇄ blocked
```

These are independent. A task can be:
- `status: 'today'` + `execution: 'active'` — Working on it now
- `status: 'today'` + `execution: 'blocked'` — Committed but waiting for input
- `status: 'today'` + `execution: 'idle'` — Committed but not started

---

## 4. Data Model Changes

### Thread Schema Updates

```typescript
// Existing thread fields (from @remy/core)
interface Thread {
  id: string
  title: string | null
  status: ThreadStatus           // 'active' | 'completed' | 'error' | 'cancelled'
  sourceType: ThreadSourceType   // 'user' | 'schedule'
  sourceId: string | null
  // ...
}

// Proposed additions
interface Thread {
  // ... existing fields ...

  taskId: string | null          // NEW: Links thread to a task
  waitingReason: string | null   // NEW: Preview of what agent is asking
  waitingSince: Date | null      // NEW: When thread entered waiting state
}
```

### Thread Status Update

Add `waiting` to the existing `ThreadStatus` enum:

```typescript
// Current
type ThreadStatus = 'active' | 'completed' | 'error' | 'cancelled'

// Proposed
type ThreadStatus = 'active' | 'waiting' | 'completed' | 'error' | 'cancelled'
```

### Database Migration

```sql
-- Add task relationship to threads
ALTER TABLE threads ADD COLUMN task_id TEXT REFERENCES tasks(id);
ALTER TABLE threads ADD COLUMN waiting_reason TEXT;
ALTER TABLE threads ADD COLUMN waiting_since TEXT;

-- Add index for task lookups
CREATE INDEX idx_threads_task_id ON threads(task_id);
```

### Zero Schema Updates

```typescript
// store/zero-schema.ts
const threadSchema = {
  tableName: 'threads',
  columns: {
    // ... existing columns ...
    taskId: { type: 'string', optional: true },
    waitingReason: { type: 'string', optional: true },
    waitingSince: { type: 'string', optional: true },
  },
  // ...
}
```

---

## 5. Focus Mode Design

### Purpose

Deep work on a **single task** with **multiple AI threads**. You're focused on one goal but can orchestrate parallel AI work toward that goal.

### Route

```
/focus/$taskId
```

### UI Layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│  ← Back                    Plan Japan Trip                    [Done ✓]   │
├──────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  TASK INFO                          THREADS (4)          [+ New Thread]  │
│  ─────────                          ───────────                          │
│  Due: Feb 15                                                             │
│  Priority: High                     ┌────────────┐ ┌────────────┐       │
│  Tags: #travel #personal            │ 🔄 Flights │ │ ⏸ Hotels   │       │
│                                     │ Comparing  │ │ Need input │       │
│  Notes (from Obsidian)              │ options... │ │            │       │
│  ─────────────────────              └────────────┘ └────────────┘       │
│  - Budget: $3000                                                         │
│  - Dates: Mar 20-30                 ┌────────────┐ ┌────────────┐       │
│  - Must see: Kyoto                  │ ✓ Visa     │ │ 🔄 Itin.   │       │
│                                     │ Complete   │ │ Drafting   │       │
│                                     └────────────┘ └────────────┘       │
│                                                                          │
├──────────────────────────────────────────────────────────────────────────┤
│  ACTIVE: Hotels                                              [Collapse]  │
│  ───────────────────────────────────────────────────────────────────     │
│                                                                          │
│  Assistant: I've found options in both Shibuya and Shinjuku.            │
│  Which neighborhood do you prefer?                                       │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────┐     │
│  │ Shinjuku - closer to trains                                [↵] │     │
│  └────────────────────────────────────────────────────────────────┘     │
│                                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```

### Key Features

| Feature | Description |
|---------|-------------|
| **Task context sidebar** | Always visible: due date, priority, tags, notes |
| **Thread grid** | All threads for this task visible at once |
| **Thread status indicators** | Visual state (🔄 active, ⏸ waiting, ✓ done) |
| **Inline thread expansion** | Click thread to interact without leaving view |
| **Obsidian note preview** | Show linked note content (read-only) |
| **New thread creation** | Spin up additional threads for parallel work |
| **Quick task completion** | Mark task done when all work is complete |

### Interactions

1. **Click thread card** → Expand inline, show full conversation
2. **Click "New Thread"** → Create thread dialog (title, initial prompt)
3. **Click "Done"** → Mark task complete, return to previous view
4. **Respond to waiting thread** → Thread returns to active, agent continues

---

## 6. Orchestrator Mode Design

### Purpose

Manage **multiple active tasks** and their threads. You're the manager of your AI workforce, keeping everything moving.

### Route

```
/orchestrate
/orchestrate?triage=true  # Jump to triage queue
```

### UI Layout: Kanban by Execution State

```
┌────────────────────────────────────────────────────────────────────────┐
│  Orchestrator                          [List ○ Board ●] [+ New Task]  │
├────────────────────────────────────────────────────────────────────────┤
│                                                                        │
│  ┌──────────────────────────────────────────────────────────────────┐ │
│  │ 🔔 4 threads need your input                      [Triage All →] │ │
│  └──────────────────────────────────────────────────────────────────┘ │
│                                                                        │
│ ┌─────────────────────┬─────────────────────┬─────────────────────┐  │
│ │ BLOCKED (2)         │ ACTIVE (2)          │ IDLE (2)            │  │
│ │                     │                     │                     │  │
│ │ ┌─────────────────┐ │ ┌─────────────────┐ │ ┌─────────────────┐ │  │
│ │ │ Plan Japan      │ │ │ Fix auth bug    │ │ │ Update docs     │ │  │
│ │ │ ───────────     │ │ │ ───────────     │ │ │ ───────────     │ │  │
│ │ │ ⏸2  🔄1  ✓1    │ │ │ 🔄3             │ │ │ Ready to start  │ │  │
│ │ │                 │ │ │                 │ │ │                 │ │  │
│ │ │ Hotels: Shibuya │ │ │ Debugging       │ │ │ [Start →]       │ │  │
│ │ │ or Shinjuku?    │ │ │ token refresh   │ │ │                 │ │  │
│ │ │                 │ │ │ issue...        │ │ └─────────────────┘ │  │
│ │ │ [Respond] [Focus│ │ │                 │ │                     │  │
│ │ └─────────────────┘ │ │ [Focus →]       │ │ ┌─────────────────┐ │  │
│ │                     │ └─────────────────┘ │ │ Review PR #42   │ │  │
│ │ ┌─────────────────┐ │                     │ │ ───────────     │ │  │
│ │ │ Write blog      │ │ ┌─────────────────┐ │ │ ✓2 All done     │ │  │
│ │ │ ───────────     │ │ │ Prep interview  │ │ │                 │ │  │
│ │ │ ⏸1  🔄1        │ │ │ ───────────     │ │ │ [Mark Complete] │ │  │
│ │ │                 │ │ │ 🔄2             │ │ └─────────────────┘ │  │
│ │ │ Technical or    │ │ │                 │ │                     │  │
│ │ │ beginner angle? │ │ │ Researching     │ │                     │  │
│ │ │                 │ │ │ company...      │ │                     │  │
│ │ │ [Respond] [Focus│ │ │                 │ │                     │  │
│ │ └─────────────────┘ │ │ [Focus →]       │ │                     │  │
│ │                     │ └─────────────────┘ │                     │  │
│ └─────────────────────┴─────────────────────┴─────────────────────┘  │
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
```

### Key Features

| Feature | Description |
|---------|-------------|
| **Attention banner** | "N threads need input" with quick triage action |
| **Three columns** | Blocked / Active / Idle (execution states) |
| **Task cards** | Thread counts, status preview, quick actions |
| **Blocked column first** | Your action items are most prominent |
| **Inline responses** | Answer questions without leaving view |
| **Focus button** | Dive deep into any single task |
| **List/Board toggle** | Alternative list view for preference |

### Task Card Anatomy

```
┌───────────────────────────────────────────────────────────────────┐
│ ⚠ Plan Japan Trip                                   [Focus →]     │
│ Due: Feb 15 · High priority                                       │
│                                                                   │
│  ⏸2  🔄1  ✓1                                                     │
│                                                                   │
│ Hotels: "Shibuya or Shinjuku?"              [Respond] [Expand]   │
└───────────────────────────────────────────────────────────────────┘
  │     │                                          │
  │     └─ Thread status counts                    └─ Quick actions
  └─ Warning indicator (has blocked threads)
```

### Triage Mode

When user clicks "Triage All", enter a focused queue for processing blocked threads:

```
┌────────────────────────────────────────────────────────────────────────┐
│  ← Orchestrator          Triage (1 of 4)                    [Exit]    │
├────────────────────────────────────────────────────────────────────────┤
│                                                                        │
│                    ┌────────────────────────────────┐                  │
│                    │       PLAN JAPAN TRIP          │                  │
│                    │       Thread: Hotels           │                  │
│                    └────────────────────────────────┘                  │
│                                                                        │
│  ┌──────────────────────────────────────────────────────────────────┐ │
│  │                                                                  │ │
│  │  I've researched hotels in both Shibuya and Shinjuku.           │ │
│  │                                                                  │ │
│  │  **Shibuya** (3 options)                                        │ │
│  │  - More nightlife, younger vibe                                 │ │
│  │  - Slightly cheaper ($150-200/night)                            │ │
│  │                                                                  │ │
│  │  **Shinjuku** (4 options)                                       │ │
│  │  - Major transit hub, easy access everywhere                    │ │
│  │  - More variety in price range                                  │ │
│  │                                                                  │ │
│  │  Which neighborhood do you prefer?                              │ │
│  │                                                                  │ │
│  └──────────────────────────────────────────────────────────────────┘ │
│                                                                        │
│  ┌──────────────────────────────────────────────────────────────────┐ │
│  │ Shinjuku - I want easy transit access                       [↵] │ │
│  └──────────────────────────────────────────────────────────────────┘ │
│                                                                        │
│  [← Previous]              [Skip for now]              [Next →]       │
│                                                                        │
│  ○ ○ ● ○                                                              │
└────────────────────────────────────────────────────────────────────────┘
```

This is similar to the existing Triage View for inbox tasks, but for **blocked threads across all tasks**.

---

## 7. Thread Lifecycle & Waiting State

### How Threads Enter "Waiting" State

The `waiting` state is triggered when the AI agent needs human input to continue. There are two primary triggers:

**1. Questions (Agent needs information/decision)**

Agent calls a `request_human_input` tool when it needs user input:
```typescript
// Agent calls tool to ask a question
{
  tool: 'request_human_input',
  args: {
    question: 'Which neighborhood do you prefer?',
    options: ['Shibuya', 'Shinjuku', 'Other']  // Optional predefined choices
  }
}
```

**2. Approvals (Agent needs permission)**

Existing approval system already pauses for human approval. This integrates with the waiting state:
```typescript
// Agent wants to use a sensitive tool
// System pauses and waits for approval
{
  tool: 'delete_file',
  args: { path: '/important/file.txt' }
  // → triggers approval flow → thread enters waiting state
}
```

**3. Manual Pause (User-triggered)**

User can manually pause a thread to think about it later.

### Waiting State Data

```typescript
interface WaitingState {
  waitingReason: string    // Summary of what agent is asking/requesting
  waitingSince: Date       // When thread entered waiting state
  waitingType: 'question' | 'approval' | 'manual'  // Why it's waiting
}
```

### UI Implications by Waiting Type

| Type | UI Treatment | User Action |
|------|--------------|-------------|
| `question` | Show question text, text input or choice buttons | Type response or select option |
| `approval` | Show proposed action, Approve/Reject buttons | Click Approve or Reject |
| `manual` | Show "Paused by you" | Click Resume or respond |

### Resuming from Waiting

When user responds to a waiting thread:
1. Create user message with response
2. Update thread status to `active`
3. Clear waiting fields (`waitingReason`, `waitingSince`)
4. Trigger agent to continue conversation

---

## 8. Route Structure

### New Routes

```
/focus/$taskId           # Focus Mode - single task, many threads
/orchestrate             # Orchestrator Mode - many tasks, many threads
/orchestrate?triage=true # Triage queue for blocked threads
```

### Navigation Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                                                                         │
│  /tasks                     Existing task management (GTD flow)         │
│    ├── ?view=inbox          Inbox view                                  │
│    ├── ?view=today          Today view ───┐                             │
│    ├── ?view=upcoming       Upcoming       │                            │
│    └── ...                                 │                            │
│                                            │ "Work on this"             │
│                                            ▼                            │
│  /focus/$taskId             Focus Mode (one task, many threads)         │
│                                            │                            │
│                                            │ "Manage all"               │
│                                            ▼                            │
│  /orchestrate               Orchestrator (many tasks, many threads)     │
│    └── ?triage=true         Blocked thread triage queue                 │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Entry Points

| Entry Point | Action |
|-------------|--------|
| Task card "Focus" button | Navigate to `/focus/$taskId` |
| Task card "Start" button | Create first thread, navigate to Focus |
| Global nav "Orchestrate" | Navigate to `/orchestrate` |
| "Triage All" button | Navigate to `/orchestrate?triage=true` |
| Keyboard shortcut | TBD (e.g., `Cmd+Shift+F` for Focus) |

---

## 9. Implementation Plan

### Phase 1: Data Model & Thread-Task Relationship
**Effort: 2-3 days**

- [ ] Add `taskId`, `waitingReason`, `waitingSince` to threads table
- [ ] Add `waiting` to thread status enum
- [ ] Update Zero schema and mutations
- [ ] Create `useThreadsByTask(taskId)` hook
- [ ] Create `getTaskExecutionState()` helper

### Phase 2: Focus Mode (MVP)
**Effort: 3-4 days**

- [ ] Create `/focus/$taskId` route
- [ ] Build Focus Mode layout component
- [ ] Task info sidebar (read from existing task data)
- [ ] Thread grid component with status indicators
- [ ] Inline thread expansion with chat interface
- [ ] "New Thread" creation flow
- [ ] Integration with existing ConversationView components

### Phase 3: Orchestrator Mode (MVP)
**Effort: 3-4 days**

- [ ] Create `/orchestrate` route
- [ ] Build Orchestrator layout (kanban columns)
- [ ] Task card component with thread summaries
- [ ] Attention banner with blocked count
- [ ] Inline response for waiting threads
- [ ] "Focus" navigation to Focus Mode

### Phase 4: Triage Queue
**Effort: 1-2 days**

- [ ] Create triage queue view (`?triage=true`)
- [ ] Card-by-card blocked thread processing
- [ ] Skip/respond/expand actions
- [ ] Progress indicator

### Phase 5: Waiting State Detection
**Effort: 2-3 days**

- [ ] Implement `request_human_input` tool for agents
- [ ] Update agent to use tool when it needs input
- [ ] Auto-transition thread to `waiting` state
- [ ] Populate `waitingReason` from tool args

### Phase 6: Polish & Integration
**Effort: 2-3 days**

- [ ] Keyboard shortcuts
- [ ] Entry points from Today View
- [ ] Obsidian note preview in Focus Mode
- [ ] List view alternative for Orchestrator
- [ ] Mobile responsiveness

### Total Estimated Effort: 13-19 days

---

## 10. Open Questions

### Decided

| Question | Decision | Rationale |
|----------|----------|-----------|
| Timer in Focus Mode? | Subtle elapsed time in header | Track time without being distracting |
| Break tracking? | No | User doesn't care about tracking breaks |
| Task-thread relationship? | One task to many threads | Simpler than many-to-many, covers use cases |
| Focus vs Orchestrator scope? | Focus = 1 task, Orchestrator = many tasks | Clearer mental model, one level of abstraction |
| Waiting state detection? | Explicit tool call + integrate with approvals | Clear, predictable. Two `waitingType` flavors: `approval` (permission) and `question` (information needed) |
| Orchestrator task filter? | "Active work" portfolio | Show tasks with `status: 'today'` OR `status: 'in_progress'` OR has active threads |
| Thread creation UX? | Simple modal | Modal with thread title and initial prompt textarea. Minimal, gets the job done |
| Task auto-completion? | Manual only | Threads completing doesn't mean task goal is achieved. User stays in control |
| Notifications? | In-app only (for now) | Badge counts in nav, attention banner in Orchestrator. Can add browser notifications later |

### Recently Resolved

| Question | Decision |
|----------|----------|
| Approval vs Question UI | Render correct form based on `waitingType`. See "UI Implications by Waiting Type" table in Section 7 |
| `in_progress` task status | Derive execution state from threads. No new status field needed |
| Thread `role` field | Removed from design. Thread title is sufficient for now |

---

## Appendix: Files to Create/Modify

### New Files

```
packages/app/src/routes/focus/$taskId.tsx      # Focus Mode route
packages/app/src/routes/orchestrate.tsx        # Orchestrator route
packages/app/src/components/focus/
  ├── FocusView.tsx                            # Main Focus layout
  ├── TaskInfoSidebar.tsx                      # Task context panel
  ├── ThreadGrid.tsx                           # Thread card grid
  └── ThreadCard.tsx                           # Individual thread card
packages/app/src/components/orchestrator/
  ├── OrchestratorView.tsx                     # Main Orchestrator layout
  ├── TaskColumn.tsx                           # Kanban column
  ├── TaskCard.tsx                             # Task with thread summary
  ├── TriageQueue.tsx                          # Blocked thread triage
  └── AttentionBanner.tsx                      # "N threads need input"
packages/app/src/hooks/
  ├── use-threads-by-task.ts                   # Query threads for task
  └── use-task-execution-state.ts              # Compute execution state
```

### Modified Files

```
packages/app/src/db/schema.ts                  # Add thread columns
packages/app/src/store/zero-schema.ts          # Update Zero schema
packages/app/src/store/zero-mutators.ts        # Thread mutations
packages/app/src/types/thread.ts               # ThreadStatus enum
packages/app/src/components/tasks/TodayView.tsx     # Add Focus entry point
packages/app/src/components/tasks/TaskCard.tsx      # Add Focus button
packages/app/src/routes/__root.tsx             # Add Orchestrate nav
```

---

## References

- [Flowtime Technique](https://zapier.com/blog/flowtime-technique/)
- [Deep Work vs Pomodoro](https://www.inspiringleadershipnow.com/pomodoro-technique-vs-deep-work/)
- [Things 3 Focus Features](https://culturedcode.com/things/features/)
- [Google ADK Multi-Agent Patterns](https://developers.googleblog.com/developers-guide-to-multi-agent-patterns-in-adk/)
- [Microsoft Agent Framework](https://learn.microsoft.com/en-us/azure/architecture/ai-ml/guide/ai-agent-design-patterns)
- [Human-in-the-Loop Best Practices](https://www.permit.io/blog/human-in-the-loop-for-ai-agents-best-practices-frameworks-use-cases-and-demo)
- [Context Switching Costs](https://reclaim.ai/blog/context-switching)
