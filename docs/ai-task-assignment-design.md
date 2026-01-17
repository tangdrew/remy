# AI Task Assignment & Orchestration UX Design

**Status:** Human-in-the-Loop Complete - Full Execution Flow Working
**Date:** 2025-01-16
**Last Updated:** 2026-01-17
**Based on:** Devin UX Research, AI Orchestrator UX Patterns, Current Remy Implementation

---

## Implementation Progress

### Summary

The AI Task Assignment feature is now **functional end-to-end with human-in-the-loop support**. Users can assign tasks to AI, review generated plans, approve them, and the AI will execute - pausing to request user input when needed via an inline generative UI widget.

### What's Working

1. **Assign Task to AI** - Click "Assign to AI" on any task in orchestrator or focus mode
2. **Plan Generation** - AI generates a structured plan with steps and confidence level
3. **Plan Review** - User sees plan in Focus Mode with approve/reject buttons
4. **Execution Trigger** - Approving a plan creates messages and triggers AI execution
5. **Kanban Board** - Shows all incomplete tasks grouped by execution state (Todo/In Progress/In Review/Done)
6. **Human-in-the-Loop** - AI can pause and request user input via `request_user_input` tool
7. **InputRequestCard** - Generative UI widget displays questions inline in message stream with response form

### Completed (All P0 Items)

| Phase | Item | Status | Notes |
|-------|------|--------|--------|
| **1.1** | Data model (plan, plan_approved_at, assigned_at, assigned_by) | ✅ Done | |
| **1.1** | Database migration (`0004_hot_gambit.sql`) | ✅ Done | |
| **1.1** | Zero schema, queries, mutators | ✅ Done | |
| **1.1** | ThreadPlan types in `types/thread.ts` | ✅ Done | |
| **1.2** | AssignToAIModal component | ✅ Done | |
| **1.3** | Entry points (button, icon, Cmd+Shift+A) | ✅ Done | |
| **1.4** | Plan generation endpoint (`/api/zero/mutate` hook) | ✅ Done | Triggers on `threads.assignToAI` |
| **1.4** | Plan generation with Claude (`plan-generator.ts`) | ✅ Done | Uses AI SDK `generateObject` |
| **2.1** | PlanAnalysisCard component | ✅ Done | |
| **2.2** | PlanEditor component | ✅ Done | |
| **2.3** | Approval flow triggers AI execution | ✅ Done | Creates messages + calls `triggerRun` |
| **3.1** | ExecutionProgress component | ✅ Done | |
| **3.2** | Plan step tracking tool (`update_plan_step`) | ✅ Done | Agent can update step status |
| **3.3** | Thread controls (Pause/Resume/Cancel) | ✅ Done | |
| **4.1** | ActivityFeed component | ✅ Done | |
| **4.2** | Activity tab toggle in Orchestrator | ✅ Done | |
| **5.1** | Board columns (Todo/In Progress/In Review/Done) | ✅ Done | Based on execution state |
| **5.2** | Card badges and execution state icons | ✅ Done | |

### State Machine

```
KANBAN COLUMNS          EXECUTION STATE      THREAD STATUS
─────────────────────────────────────────────────────────
Todo                    idle                 (no threads / all resolved)
In Progress             active               planning | active
In Review               blocked              waiting
Done                    (task.status)        n/a
```

**Execution State Icons:**
- ○ Gray circle = idle (no AI work)
- 💬 Blue message = planning (plan awaiting approval)
- 🔄 Green spinner = active (AI executing)
- 🕐 Orange clock = waiting (blocked, needs input)

### Remaining Work

| Phase | Item | Priority | Notes |
|-------|------|----------|-------|
| **3.2** | Agent actually calls `update_plan_step` during execution | ✅ Done | Enhanced system prompt with mandatory instructions |
| **3.4** | `request_user_input` tool for HIL patterns | ✅ Done | Agent can pause and request info |
| **3.5** | InputRequestCard generative UI widget | ✅ Done | Inline form in message stream |
| **6** | Bulk Assignment (multi-select, BulkAssignModal) | P1 | |
| **7** | Browser Notifications | P2 | |
| **8** | Knowledge System (capture, management, application) | P2 | Requires new table |
| **9** | Polish (keyboard nav, mobile, loading states) | P2 | |

### Key Files

**Backend Integration:**
```
packages/app/src/routes/api/zero/mutate.ts      ✅ Triggers plan generation on assignToAI
packages/app/src/agent/plan-generator.ts        ✅ Claude-powered plan generation
packages/app/src/agent/plan-tracker.ts          ✅ update_plan_step tool for agents
packages/app/src/agent/thread-control.ts        ✅ request_user_input tool for HIL
packages/app/src/routes/api/threads/$threadId.run.ts  ✅ Injects plan into agent context
```

**Frontend Components:**
```
packages/app/src/components/orchestrator/
  AssignToAIModal.tsx       ✅
  PlanAnalysisCard.tsx      ✅
  PlanEditor.tsx            ✅
  ExecutionProgress.tsx     ✅
  ActivityFeed.tsx          ✅
  OrchestratorTaskCard.tsx  ✅ (execution state icons)

packages/app/src/components/focus/
  PlanReviewCard.tsx        ✅ (approve triggers execution)
  TaskDetailView.tsx        ✅ (shows plan review UI)
  ThreadPanel.tsx           ✅ (shows plan in thread view, toolResultRenderer for HIL)

packages/app/src/components/chat/
  InputRequestCard.tsx      ✅ (generative UI for request_user_input)
  MessagePart.tsx           ✅ (toolResultRenderer support)
  MessageBubble.tsx         ✅ (passes toolResultRenderer)
```

**Hooks & State:**
```
packages/app/src/hooks/use-orchestrator-data.ts     ✅ Shows all incomplete tasks
packages/app/src/hooks/use-task-execution-state.ts  ✅ planning treated as active
packages/app/src/hooks/use-threads-by-task.ts       ✅ Includes plan field + approve/reject
packages/app/src/store/zero-queries.ts              ✅ tasks.incomplete query
```

### How It Works

1. **Assignment**: User clicks "Assign to AI" → `AssignToAIModal` opens
2. **Thread Creation**: On submit, `threads.assignToAI` mutator creates thread with `status='planning'`
3. **Plan Generation**: `/api/zero/mutate.ts` detects this mutation and triggers `generateThreadPlan()`
4. **Plan Storage**: Generated plan is saved to thread's `plan` column
5. **Plan Review**: User sees `PlanReviewCard` in Focus Mode or `PlanAnalysisCard` in Orchestrator modal
6. **Approval**: User clicks "Approve & Start" → `PlanReviewCard.handleApproveAndStart()`:
   - Calls `approvePlan` mutator (status → 'active', plan_approved_at set)
   - Creates user message "Execute the approved plan."
   - Creates assistant message placeholder
   - Calls `triggerRun()` to start AI execution
7. **Execution**: Agent receives plan in system prompt and executes steps

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Jobs to Be Done](#2-jobs-to-be-done)
3. [Problems We're Solving](#3-problems-were-solving)
4. [Core Concepts](#4-core-concepts)
5. [Solutions Design](#5-solutions-design)
6. [Data Model Changes](#6-data-model-changes)
7. [Implementation Plan](#7-implementation-plan)
8. [Open Questions](#8-open-questions)

---

## 1. Executive Summary

### The Gap

Remy has solid foundations for task management (GTD-style inbox/today/upcoming) and AI execution (threads with messages, waiting states, approvals). However, there's a critical missing piece: **no way to assign a task to AI and have it start working**.

Current flow to start AI on a task:
1. Navigate to Focus Mode (`/focus/$taskId`)
2. Click "New Thread"
3. Enter thread title
4. Type initial message
5. Send message to trigger AI

**This is too much friction.** Users want to say "AI, work on this" and move on.

### The Vision

Inspired by Devin's Linear integration, we want Remy to feel like a **teammate you delegate to**, not a tool you operate. The core interaction should be:

```
Tag task with "ai" label → AI analyzes and proposes plan → User approves → AI works → AI notifies when done/blocked
```

### Key Design Principles

1. **Delegation, not conversation** - The first-class object is a Task, not a message
2. **Analyze before execute** - AI proposes a plan for approval before starting
3. **Async by default** - AI works in background, notifies when needed
4. **Trust through transparency** - Show confidence, progress, and reasoning
5. **Learn over time** - Capture knowledge from interactions

---

## 2. Jobs to Be Done

### Primary JTBD

| Job | User Statement | Current Support |
|-----|----------------|-----------------|
| **Delegate work** | "Work on this task and tell me when you're done or stuck" | ❌ No "assign to AI" action |
| **Collaborate on work** | "Let's work on this together in real-time" | ✅ Focus Mode exists |
| **Stay informed** | "Show me what's happening without me asking" | ⚠️ Attention Banner only |
| **Maintain control** | "Ask me before doing anything risky" | ✅ Approval system exists |
| **Review & validate** | "Let me check your work before it's final" | ⚠️ No artifact review |
| **Recover from mistakes** | "Undo that / try a different approach" | ❌ No undo/retry |
| **Batch delegate** | "Assign these 5 tasks to AI" | ❌ No bulk operations |

### Remy-Specific JTBD

| Job | User Statement |
|-----|----------------|
| **Plan my day** | "Show me my tasks and help me decide which ones AI can handle" |
| **Quick triage** | "3 things need my input - let me blast through them" |
| **Track portfolio** | "What's the status of everything AI is working on?" |
| **Context switch** | "I was collaborating on this task, but need to step away - AI continue" |

---

## 3. Problems We're Solving

### Current State Gaps

| Problem | Impact | Severity |
|---------|--------|----------|
| No "assign to AI" action | Can't delegate without manual thread creation | **Critical** |
| No analysis-before-execution | AI starts immediately, no plan review | **High** |
| No confidence signals | User can't tell if AI will succeed | **High** |
| No activity feed | Must check each task individually | **High** |
| No async notifications | Miss updates when not looking at app | **Medium** |
| No knowledge capture | AI asks same questions repeatedly | **Medium** |
| No bulk assignment | Must assign tasks one at a time | **Medium** |
| Initial message not sent | Thread created but AI doesn't start | **Bug** |

### UX Research Insights (Problems to Avoid)

| Anti-Pattern | Risk | Mitigation |
|--------------|------|------------|
| Treating it like a chatbot | Wrong mental model, users expect conversation | Task-centric UI, not chat-centric |
| Auto-executing without plan | Users don't trust what they don't understand | Always show plan, require approval |
| Binary approve/reject | Can't say "do this part, change that" | Editable plans, partial approval |
| Opaque execution | Users don't trust what they can't see | Step-by-step progress, tool traces |
| Outputs as text walls | Hard to review and act on | Artifact-first with typed outputs |

---

## 4. Core Concepts

### 4.1 Unit of Work Hierarchy

```
Task (GTD commitment - what user wants done)
  └── Thread (execution context - AI working on task)
        └── Run (single execution attempt)
              └── Step (individual action: read file, call API, etc.)
```

**Current state:** Task → Thread → Message
**Addition needed:** Explicit "Run" concept for tracking execution attempts

### 4.2 Thread Execution States

```
┌─────────────────────────────────────────────────────────────────────────┐
│                                                                         │
│  ┌──────────┐   ┌──────────┐   ┌──────────┐   ┌──────────┐            │
│  │ PLANNING │──→│ APPROVED │──→│ RUNNING  │──→│COMPLETED │            │
│  └──────────┘   └──────────┘   └──────────┘   └──────────┘            │
│       │              │              │                                   │
│       │              │              ↓                                   │
│       │              │         ┌──────────┐                            │
│       │              │         │ WAITING  │ ← needs human input        │
│       │              │         └──────────┘                            │
│       │              │              │                                   │
│       ↓              │              ↓                                   │
│  ┌──────────┐        │         ┌──────────┐                            │
│  │ REJECTED │        │         │  FAILED  │                            │
│  └──────────┘        │         └──────────┘                            │
│                      │                                                  │
│                      └── user edits plan, loop back                     │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

**New state needed:** `planning` (AI has analyzed but not started execution)

### 4.3 Two Modes: Sync + Async

| Aspect | Sync Mode (Focus) | Async Mode (Orchestrate) |
|--------|-------------------|--------------------------|
| Mental model | Pair programming | Delegation |
| User attention | Active, watching | Review later |
| AI communication | Streaming, real-time | Checkpoints, notifications |
| Best for | Complex/uncertain tasks | Well-defined tasks |
| Entry point | `/focus/$taskId` | Assign from anywhere |

**Key capability:** Users can start in Focus (sync), leave, and AI continues (async).

### 4.4 The Plan-Approve-Execute Loop

This is the backbone of trustworthy AI orchestration:

```
┌────────────────────────────────────────────────────────────────────────┐
│                                                                        │
│   1. ASSIGN        2. ANALYZE       3. APPROVE       4. EXECUTE       │
│   ────────         ────────         ────────         ────────         │
│   User tags        AI reads task    User reviews     AI works on      │
│   task with        and proposes     plan, edits,     plan steps,      │
│   "ai" label       plan + asks      approves         notifies on      │
│                    questions                         completion       │
│                                                                        │
│        │               │                │                │            │
│        ↓               ↓                ↓                ↓            │
│   ┌─────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐        │
│   │  Task   │───→│ Planning │───→│ Approved │───→│ Running  │        │
│   │  idle   │    │  thread  │    │  thread  │    │  thread  │        │
│   └─────────┘    └──────────┘    └──────────┘    └──────────┘        │
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
```

### 4.5 Confidence Indicators

AI should signal how likely it is to succeed:

| Level | Indicator | Meaning | User Action |
|-------|-----------|---------|-------------|
| High | 🟢 | Task is clear, AI has done similar before | Approve and let run |
| Medium | 🟠 | Some uncertainty, may need guidance | Review plan carefully |
| Low | 🔴 | Task is vague or complex | Provide more context or collaborate |

### 4.6 Knowledge Capture

When user answers a question, offer to save for future:

```
User answers: "Use the staging API at api.staging.example.com"
                    ↓
AI proposes: "Save to Knowledge: 'Staging API endpoint is api.staging.example.com'"
                    ↓
User confirms → Knowledge stored → Future runs use automatically
```

---

## 5. Solutions Design

### 5.1 Assignment Entry Points

| Location | Trigger | Behavior |
|----------|---------|----------|
| Task card (Orchestrator) | "Assign to AI" button | Opens Assignment Modal |
| Task card (Today View) | "🤖" icon on hover | Opens Assignment Modal |
| Task row (any list) | Add "ai" label | Triggers immediate analysis |
| Bulk select | "Assign X to AI" button | Opens Bulk Assignment Modal |
| Command palette | `Cmd+Shift+A` | Task picker → Assignment Modal |
| Task detail | "Assign to AI" in actions | Opens Assignment Modal |

### 5.2 Assignment Modal (Single Task)

```
┌──────────────────────────────────────────────────────────────────────┐
│ Assign to AI                                                    [×]  │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│ Task: Fix auth token refresh issue                                   │
│ ───────────────────────────────────────────────────────────────────  │
│                                                                      │
│ How should AI work on this?                                          │
│                                                                      │
│ ┌────────────────────────────────────────────────────────────────┐  │
│ │ ● Analyze first (recommended)                                  │  │
│ │   AI proposes a plan for your approval before starting         │  │
│ │                                                                 │  │
│ │ ○ Start immediately                                            │  │
│ │   AI begins working and notifies when done or blocked          │  │
│ └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│ Additional context (optional):                                       │
│ ┌────────────────────────────────────────────────────────────────┐  │
│ │ The issue affects users inactive for >30 minutes. Check the    │  │
│ │ auth service token expiry logic in packages/auth/              │  │
│ │                                                                 │  │
│ └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│ ☑ Include task description as context                               │
│ ☑ Include linked notes (if any)                                     │
│                                                                      │
│                                    ┌────────────────────────────┐   │
│                                    │      Assign to AI          │   │
│                                    └────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────┘
```

### 5.3 Plan Analysis View (New Thread State)

After assignment with "Analyze first", task card shows:

```
┌──────────────────────────────────────────────────────────────────────┐
│ Fix auth token refresh issue                           🟠 Analyzing  │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│ ⏳ AI is analyzing this task...                                      │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

Once analysis complete:

```
┌──────────────────────────────────────────────────────────────────────┐
│ Fix auth token refresh issue                      🟢 Ready to start  │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│ ┌─ AI Analysis ───────────────────────────────────────────────────┐ │
│ │                                                                  │ │
│ │ Confidence: 🟢 High                                              │ │
│ │                                                                  │ │
│ │ I've analyzed the task and codebase. Here's my plan:            │ │
│ │                                                                  │ │
│ │ ☐ 1. Review auth service token configuration                    │ │
│ │      → packages/auth/src/token-service.ts                       │ │
│ │                                                                  │ │
│ │ ☐ 2. Identify the 30-minute timeout setting                     │ │
│ │      → Check config and environment variables                   │ │
│ │                                                                  │ │
│ │ ☐ 3. Implement proactive token refresh                          │ │
│ │      → Refresh at 25-minute mark before expiry                  │ │
│ │                                                                  │ │
│ │ ☐ 4. Add tests for refresh logic                                │ │
│ │                                                                  │ │
│ │ ☐ 5. Test with simulated inactive user                          │ │
│ │                                                                  │ │
│ │ Questions before I start:                                        │ │
│ │ • Is there a test user account I should use?                    │ │
│ │ • Should I also fix the mobile app, or just web?                │ │
│ │                                                                  │ │
│ │ ┌──────────────────────────────────────────────────────────────┐│ │
│ │ │ Answer questions or adjust the plan...                       ││ │
│ │ └──────────────────────────────────────────────────────────────┘│ │
│ │                                                                  │ │
│ └──────────────────────────────────────────────────────────────────┘ │
│                                                                      │
│ [Edit Plan]              [Reject]              [✓ Approve & Start]   │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

### 5.4 Execution Progress View

Once approved and running:

```
┌──────────────────────────────────────────────────────────────────────┐
│ Fix auth token refresh issue                          🔄 Running 2/5 │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│ Plan Progress:                                                       │
│ ├── ✓ Review auth service (completed)                               │
│ ├── ● Identify timeout setting (in progress...)                     │
│ ├── ○ Implement refresh logic                                        │
│ ├── ○ Add tests                                                      │
│ └── ○ Test with user                                                 │
│                                                                      │
│ ─────────────────────────────────────────────────────────────────── │
│                                                                      │
│ Current activity:                                                    │
│ Reading packages/auth/src/config.ts                                  │
│                                                                      │
│ [View Details]         [Pause]         [Take Over]         [Cancel]  │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

### 5.5 Activity Feed (New View)

New route: `/orchestrate/activity`

```
┌──────────────────────────────────────────────────────────────────────┐
│ Activity                                           [All] [Needs Me]  │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│ ● Now ─────────────────────────────────────────────────────────────  │
│                                                                      │
│   🔄 Fix auth bug                                          2 min ago │
│      Executing step 3/5: Implementing token refresh                  │
│      [View]                                                          │
│                                                                      │
│   🟠 Update API docs                                       5 min ago │
│      💬 "Should I include code examples for each endpoint?"          │
│      [Reply] [View Thread]                                           │
│                                                                      │
│ ● Earlier ─────────────────────────────────────────────────────────  │
│                                                                      │
│   ✅ Refactor login flow                                  15 min ago │
│      Completed! 3 files changed, 12 tests added                      │
│      [Review Changes] [Mark Task Done]                               │
│                                                                      │
│   🔴 Research competitor pricing                           1 hr ago  │
│      Failed: Could not access pricing page (403 blocked)             │
│      [Retry] [Take Over] [Archive]                                   │
│                                                                      │
│   📋 Write unit tests                                      2 hr ago  │
│      Plan ready for review                                           │
│      [Review Plan] [Approve]                                         │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

### 5.6 Bulk Assignment

```
┌──────────────────────────────────────────────────────────────────────┐
│ Assign 4 Tasks to AI                                            [×]  │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│ Selected tasks:                                                      │
│ ┌────────────────────────────────────────────────────────────────┐  │
│ │ ☑ Fix auth bug              🟢 Has context         Ready       │  │
│ │ ☑ Update API docs           🟢 Has context         Ready       │  │
│ │ ☑ Refactor login            🟠 Vague               Needs info  │  │
│ │ ☑ Write unit tests          🟢 Has context         Ready       │  │
│ └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│ ⚠️ 1 task needs more context before AI can work on it               │
│                                                                      │
│ Strategy:                                                            │
│ ● Analyze all, then I'll approve each                               │
│ ○ Start all immediately (skip analysis)                             │
│                                                                      │
│                    ┌─────────────────────────────────────────────┐  │
│                    │      Assign 4 Tasks                         │  │
│                    └─────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### 5.7 Enhanced Orchestrator Board

Updated column mapping:

| Column | Tasks Shown | Badge |
|--------|-------------|-------|
| **Planning** | Threads in `planning` state (awaiting approval) | 📋 |
| **Running** | Threads in `active` state | 🔄 |
| **Waiting** | Threads in `waiting` state (needs human) | ⏸️ |
| **Done** | Tasks completed today | ✅ |

```
┌────────────────────────────────────────────────────────────────────────┐
│ Orchestrate                              [Activity] [Board] [+ Assign] │
├────────────────────────────────────────────────────────────────────────┤
│ ┌────────────────────────────────────────────────────────────────────┐│
│ │ 🔔 3 items need your attention                    [Triage All →]   ││
│ └────────────────────────────────────────────────────────────────────┘│
│                                                                        │
│ ┌──────────────┬──────────────┬──────────────┬──────────────┐        │
│ │ 📋 Planning  │ 🔄 Running   │ ⏸️ Waiting    │ ✅ Done      │        │
│ │ (2)          │ (3)          │ (2)          │ (5)          │        │
│ │              │              │              │              │        │
│ │ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │        │
│ │ │Task 🟢   │ │ │Task      │ │ │Task 🟠   │ │ │Task ✓    │ │        │
│ │ │Ready for │ │ │Step 3/5  │ │ │Question  │ │ │Complete  │ │        │
│ │ │approval  │ │ │Running...│ │ │pending   │ │ │          │ │        │
│ │ └──────────┘ │ └──────────┘ │ └──────────┘ │ └──────────┘ │        │
│ │              │              │              │              │        │
│ │ [Review]     │ [View]       │ [Respond]    │ [Details]    │        │
│ └──────────────┴──────────────┴──────────────┴──────────────┘        │
└────────────────────────────────────────────────────────────────────────┘
```

### 5.8 Thread Controls

New actions available on threads:

| Action | When Available | Effect |
|--------|----------------|--------|
| **Pause** | Thread is `active` | Sets to `waiting` with type `manual` |
| **Resume** | Thread is `waiting` | Sets to `active`, continues execution |
| **Take Over** | Any state | Opens Focus Mode, pauses AI |
| **Cancel** | Any non-completed | Archives thread, stops execution |
| **Retry** | Thread `failed` | Creates new run attempt |
| **Edit Plan** | Thread is `planning` | Opens plan editor |

### 5.9 Knowledge Capture Flow

After user answers a question:

```
┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│ AI: What API endpoint should I use for authentication?               │
│                                                                      │
│ You: Use the staging API at api.staging.example.com with the         │
│      API key from 1Password under "Staging Credentials"              │
│                                                                      │
│ ┌────────────────────────────────────────────────────────────────┐  │
│ │ 💡 Save to Knowledge?                                           │  │
│ │                                                                 │  │
│ │ "For authentication, use staging API at api.staging.example.com │  │
│ │  with API key from 1Password 'Staging Credentials'"             │  │
│ │                                                                 │  │
│ │ Tags: [api] [auth] [staging]                                    │  │
│ │                                                                 │  │
│ │ [Save]  [Edit & Save]  [Don't Save]                            │  │
│ └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 6. Data Model Changes

### 6.1 Thread Schema Updates

```sql
-- Add planning state support
ALTER TABLE threads ADD COLUMN plan JSONB;
-- Structure: { steps: [{title, description, status}], confidence: 'high'|'medium'|'low', questions: string[] }

ALTER TABLE threads ADD COLUMN plan_approved_at TEXT;
ALTER TABLE threads ADD COLUMN assigned_at TEXT;
ALTER TABLE threads ADD COLUMN assigned_by TEXT; -- 'user' | 'bulk' | 'schedule' | 'label'

-- Update status enum to include 'planning'
-- Note: Postgres enums can't be easily modified, so we use text with CHECK constraint
-- Current: active, waiting, archived, resolved
-- New: planning, active, waiting, archived, resolved, failed
```

### 6.2 New Knowledge Table

```sql
CREATE TABLE knowledge (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags JSONB DEFAULT '[]',
  source_thread_id TEXT REFERENCES threads(id),
  source_message_id TEXT REFERENCES messages(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_knowledge_tags ON knowledge USING gin(tags);
```

### 6.3 Activity Log Table (Optional)

```sql
CREATE TABLE activity_log (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL, -- 'thread_created', 'plan_approved', 'step_completed', 'waiting', 'completed', 'failed'
  thread_id TEXT REFERENCES threads(id),
  task_id TEXT REFERENCES tasks(id),
  message TEXT,
  metadata JSONB,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_activity_log_thread ON activity_log(thread_id);
CREATE INDEX idx_activity_log_created ON activity_log(created_at DESC);
```

### 6.4 Zero Schema Updates

```typescript
// store/zero-schema.ts additions

// Thread plan structure
interface ThreadPlan {
  steps: Array<{
    id: string;
    title: string;
    description?: string;
    status: 'pending' | 'running' | 'completed' | 'failed';
  }>;
  confidence: 'high' | 'medium' | 'low';
  questions?: string[];
}

// New thread fields
plan: { type: 'json', optional: true } as ThreadPlan,
plan_approved_at: { type: 'string', optional: true },
assigned_at: { type: 'string', optional: true },
assigned_by: { type: 'string', optional: true },
```

### 6.5 New Queries

```typescript
// store/zero-queries.ts additions

threads: {
  // Threads awaiting plan approval
  planning: defineQuery(() =>
    zql.threads
      .where("status", "planning")
      .orderBy("created_at", "desc")
  ),

  // All threads needing attention (planning OR waiting)
  needsAttention: defineQuery(() =>
    zql.threads
      .where(({ cmp, or }) =>
        or(cmp("status", "planning"), cmp("status", "waiting"))
      )
      .orderBy("created_at", "desc")
  ),
}

knowledge: {
  all: defineQuery(() =>
    zql.knowledge.orderBy("updated_at", "desc")
  ),

  byTags: defineQuery(
    z.object({ tags: z.array(z.string()) }),
    ({ args: { tags } }) =>
      zql.knowledge.where(/* tag contains any */)
  ),

  search: defineQuery(
    z.object({ query: z.string() }),
    ({ args: { query } }) =>
      zql.knowledge.where(/* full text search */)
  ),
}
```

### 6.6 New Mutators

```typescript
// store/zero-mutators.ts additions

threads: {
  // Assign task to AI (create thread with planning status)
  assignToAI: defineMutator(
    z.object({
      id: z.string(),
      taskId: z.string(),
      title: z.string(),
      context: z.string().optional(),
      mode: z.enum(['analyze', 'immediate']),
      timestamp: z.number(),
    }),
    async ({ tx, args }) => {
      await tx.mutate.threads.insert({
        id: args.id,
        task_id: args.taskId,
        title: args.title,
        status: args.mode === 'analyze' ? 'planning' : 'active',
        source_type: 'orchestrator',
        assigned_at: args.timestamp,
        assigned_by: 'user',
        created_at: args.timestamp,
        updated_at: args.timestamp,
      });
    }
  ),

  // Approve plan and start execution
  approvePlan: defineMutator(
    z.object({
      id: z.string(),
      plan: z.object({ /* ThreadPlan */ }),
      timestamp: z.number(),
    }),
    async ({ tx, args }) => {
      await tx.mutate.threads.update({
        id: args.id,
        status: 'active',
        plan: args.plan,
        plan_approved_at: args.timestamp,
        updated_at: args.timestamp,
      });
    }
  ),

  // Reject plan
  rejectPlan: defineMutator(
    z.object({
      id: z.string(),
      timestamp: z.number(),
    }),
    async ({ tx, args }) => {
      await tx.mutate.threads.update({
        id: args.id,
        status: 'archived',
        updated_at: args.timestamp,
      });
    }
  ),

  // Update plan step status
  updatePlanStep: defineMutator(
    z.object({
      threadId: z.string(),
      stepId: z.string(),
      status: z.enum(['pending', 'running', 'completed', 'failed']),
      timestamp: z.number(),
    }),
    async ({ tx, args }) => {
      // Update the specific step in the plan JSON
    }
  ),

  // Pause thread
  pause: defineMutator(
    z.object({
      id: z.string(),
      timestamp: z.number(),
    }),
    async ({ tx, args }) => {
      await tx.mutate.threads.update({
        id: args.id,
        status: 'waiting',
        waiting_type: 'manual',
        waiting_reason: 'Paused by user',
        waiting_since: args.timestamp,
        updated_at: args.timestamp,
      });
    }
  ),
}

knowledge: {
  create: defineMutator(
    z.object({
      id: z.string(),
      title: z.string(),
      content: z.string(),
      tags: z.array(z.string()),
      sourceThreadId: z.string().optional(),
      sourceMessageId: z.string().optional(),
      timestamp: z.number(),
    }),
    async ({ tx, args }) => {
      await tx.mutate.knowledge.insert({
        id: args.id,
        title: args.title,
        content: args.content,
        tags: args.tags,
        source_thread_id: args.sourceThreadId,
        source_message_id: args.sourceMessageId,
        created_at: args.timestamp,
        updated_at: args.timestamp,
      });
    }
  ),
}
```

---

## 7. Implementation Plan

### Phase 1: Assignment Flow (P0) - Foundation ✅ COMPLETE

**Goal:** Enable "Assign to AI" action that creates a thread and triggers analysis

#### 1.1 Data Model Updates
- [x] Add `plan`, `plan_approved_at`, `assigned_at`, `assigned_by` columns to threads
- [x] Add `planning` and `failed` to thread status enum (via migration)
- [x] Update Zero schema with new fields
- [x] Add new queries: `threads.planning`, `threads.needsAttention`, `tasks.incomplete`
- [x] Add new mutators: `threads.assignToAI`, `threads.approvePlan`, `threads.rejectPlan`, `threads.updatePlanStep`, `threads.pause`

**Files modified:**
- `packages/hub/src/db/drizzle-schema.ts` ✅
- `packages/hub/drizzle/0004_hot_gambit.sql` ✅ (new migration)
- `packages/app/src/store/zero-schema.ts` ✅
- `packages/app/src/store/zero-queries.ts` ✅
- `packages/app/src/store/zero-mutators.ts` ✅
- `packages/app/src/types/thread.ts` ✅

#### 1.2 Assignment Modal Component
- [x] Create `AssignToAIModal` component
- [x] Mode selector: "Analyze first" vs "Start immediately"
- [x] Context input textarea
- [x] Include task description checkbox
- [x] Trigger thread creation on submit

**Files created:**
- `packages/app/src/components/orchestrator/AssignToAIModal.tsx` ✅

#### 1.3 Assignment Entry Points
- [x] Add "Assign to AI" button to `OrchestratorTaskCard`
- [x] Add robot icon to task rows in `TodayView`
- [x] Add keyboard shortcut `Cmd+Shift+A` to command palette

**Files modified:**
- `packages/app/src/components/orchestrator/OrchestratorTaskCard.tsx` ✅
- `packages/app/src/components/tasks/TodayView.tsx` ✅
- `packages/app/src/commands/groups/global.ts` ✅

#### 1.4 Backend: Plan Generation ✅ COMPLETE
- [x] Plan generation triggers on `threads.assignToAI` mutation (in `/api/zero/mutate.ts`)
- [x] Implement plan generation with Claude (`plan-generator.ts`)
- [x] Return structured plan with confidence + questions
- [x] Update thread with plan JSON

**Files created:**
- `packages/app/src/agent/plan-generator.ts` ✅
- `packages/app/src/routes/api/threads/$threadId.analyze.ts` ✅ (endpoint exists but not used directly)

**Files modified:**
- `packages/app/src/routes/api/zero/mutate.ts` ✅ (triggers plan generation after assignToAI)

### Phase 2: Plan Review & Approval (P0) ✅ COMPLETE

**Goal:** Show AI's plan and let user approve/edit before execution

#### 2.1 Plan Analysis View Component
- [x] Create `PlanAnalysisCard` component showing:
  - Confidence indicator (🟢🟠🔴)
  - Plan steps as checklist
  - Questions section
  - Reply input for questions
  - Approve/Reject/Edit buttons
- [x] Integrate into `OrchestratorTaskModal`
- [x] Create `PlanReviewCard` for Focus Mode

**Files created:**
- `packages/app/src/components/orchestrator/PlanAnalysisCard.tsx` ✅
- `packages/app/src/components/focus/PlanReviewCard.tsx` ✅

**Files modified:**
- `packages/app/src/components/orchestrator/OrchestratorTaskModal.tsx` ✅
- `packages/app/src/components/focus/TaskDetailView.tsx` ✅

#### 2.2 Plan Editor
- [x] Create `PlanEditor` component for editing steps
- [x] Up/down buttons to reorder steps
- [x] Add/remove steps
- [x] Edit step descriptions inline

**Files created:**
- `packages/app/src/components/orchestrator/PlanEditor.tsx` ✅

#### 2.3 Approval Flow ✅ COMPLETE
- [x] On approve: Call `mutators.threads.approvePlan`
- [x] On approve: Create user/assistant messages and call `triggerRun` to start execution
- [x] On reject: Call `mutators.threads.rejectPlan`
- [x] Handle question responses before approval

**Files modified:**
- `packages/app/src/components/focus/PlanReviewCard.tsx` ✅ (full approval flow with triggerRun)
- `packages/app/src/components/orchestrator/PlanAnalysisCard.tsx` ✅ (full approval flow)

### Phase 3: Execution Progress (P0) ✅ COMPLETE

**Goal:** Show real-time progress as AI executes the plan

#### 3.1 Progress Visualization
- [x] Create `ExecutionProgress` component
- [x] Show plan steps with status (pending/running/completed/failed)
- [x] Show current activity (what AI is doing now)
- [x] Action buttons: View Details, Pause, Take Over, Cancel

**Files created:**
- `packages/app/src/components/orchestrator/ExecutionProgress.tsx` ✅

#### 3.2 Step Status Updates ✅ COMPLETE
- [x] Backend: `update_plan_step` tool for agents to update step status
- [x] Plan steps injected into agent system prompt on approved threads
- [x] Frontend: Subscribe to step status changes (via Zero sync)
- [ ] Show step completion animations (P2 polish)

**Files created:**
- `packages/app/src/agent/plan-tracker.ts` ✅

**Files modified:**
- `packages/app/src/routes/api/threads/$threadId.run.ts` ✅ (injects plan into system prompt)
- `packages/app/src/agent/index.ts` ✅ (integrates plan step tool)

#### 3.3 Thread Controls
- [x] Add Pause button (sets `waiting` with type `manual`)
- [x] Add Resume button (clears waiting state)
- [x] Add Cancel button (archives thread)

**Files modified:**
- `packages/app/src/components/focus/ThreadPanel.tsx` ✅
- `packages/app/src/components/orchestrator/OrchestratorTaskCard.tsx` ✅

#### 3.4 Human-in-the-Loop Tool ✅ COMPLETE
- [x] Backend: `request_user_input` tool for agents to pause and request info
- [x] Tool sets thread to `waiting` state with `waiting_type: 'question'`
- [x] System prompt instructs AI when to use the tool
- [x] Thread auto-resumes when user responds (existing flow)

**How it works:**
1. AI realizes it needs user input (missing details, decisions, clarification)
2. AI calls `request_user_input({ reason: "Need ceremony details", questions: [...] })`
3. Tool updates thread: `status: 'waiting'`, `waiting_type: 'question'`, `waiting_reason: ...`
4. Agent run completes (doesn't continue looping)
5. User sees thread in orchestrator with orange "Waiting" badge
6. User responds in ThreadPanel
7. ThreadPanel auto-resumes thread (existing implementation)
8. AI continues execution with the new context

**Files created:**
- `packages/tools/src/thread/index.ts` ✅ (reusable plugin for @remy/tools)
- `packages/app/src/agent/thread-control.ts` ✅ (AI SDK compatible tool)

**Files modified:**
- `packages/tools/src/index.ts` ✅ (exports ThreadPlugin)
- `packages/app/src/agent/index.ts` ✅ (integrates thread control tools)
- `packages/app/src/routes/api/threads/$threadId.run.ts` ✅ (updated system prompt)

#### 3.5 InputRequestCard Generative UI Widget ✅ COMPLETE
- [x] Create `InputRequestCard` component for inline question display
- [x] Shows questions as numbered list with textarea for response
- [x] Interactive when thread is waiting, compact "Answered" state after
- [x] Integrated via `toolResultRenderer` pattern in MessagePart
- [x] Removed duplicate WaitingBanner for question types

**How it works:**
1. AI calls `request_user_input` tool with reason and questions
2. Tool result is stored in message_parts with `tool_name` and `tool_result`
3. `MessagePart` component receives `toolResultRenderer` from `ThreadPanel`
4. Renderer detects `request_user_input` results and renders `InputRequestCard`
5. Card shows interactive form when `thread.status === 'waiting'`
6. User submits response → `handleSendMessage` resumes thread
7. Card collapses to "Answered" state after thread resumes

**Files created:**
- `packages/app/src/components/chat/InputRequestCard.tsx` ✅

**Files modified:**
- `packages/app/src/components/chat/MessagePart.tsx` ✅ (added toolResultRenderer prop)
- `packages/app/src/components/chat/MessageBubble.tsx` ✅ (passes toolResultRenderer)
- `packages/app/src/components/task-details/ThreadPanel.tsx` ✅ (creates toolResultRenderer, hides banner for questions)
- `packages/app/src/agent/index.ts` ✅ (saves tool_call parts for built-in tools, saves tool_name on tool_result, fixed AI SDK message format for Anthropic)

### Phase 4: Activity Feed (P1)

**Goal:** Centralized view of all AI activity

#### 4.1 Activity Feed Component
- [x] Create `ActivityFeed` component
- [x] Filter: All / Needs Me
- [x] Show: status icon, task title, message, time, actions
- [x] Time grouping: Now, Earlier, Yesterday
- [x] Quick actions: Reply, View, Approve, Retry

**Files created:**
- `packages/app/src/components/orchestrator/ActivityFeed.tsx` ✅

#### 4.2 Activity Route
- [x] Add tab toggle in Orchestrator header: Board / Activity
- [x] Route: `/orchestrate?view=activity`

**Files modified:**
- `packages/app/src/routes/orchestrate.tsx` ✅

### Phase 5: Orchestrator Board Updates (P1) ✅ COMPLETE

**Goal:** Update board columns to reflect new states

#### 5.1 Column Updates
- [x] Simplified to 4 columns: Todo, In Progress, In Review, Done
- [x] Planning threads treated as "active" (show in In Progress)
- [x] Board shows ALL incomplete tasks (removed status filtering)
- [x] `tasks.incomplete` query fetches all non-done tasks

**Design Decision:** Planning is a sub-state of "In Progress", not a separate column.
This keeps the board clean while still surfacing planning threads via icons/badges.

**Files modified:**
- `packages/app/src/routes/orchestrate.tsx` ✅
- `packages/app/src/hooks/use-orchestrator-data.ts` ✅ (uses `tasks.incomplete`)
- `packages/app/src/hooks/use-task-execution-state.ts` ✅ (planning = active)
- `packages/app/src/store/zero-queries.ts` ✅ (`tasks.incomplete` query)

#### 5.2 Card Updates
- [x] Execution state icons (idle/planning/active/waiting)
- [x] Show confidence indicator on cards (green/yellow/red badge)
- [x] Show plan step progress (2/5 badge)
- [x] Show "Review plan" badge for planning state

**Files modified:**
- `packages/app/src/components/orchestrator/OrchestratorTaskCard.tsx` ✅

### Phase 6: Bulk Assignment (P1)

**Goal:** Assign multiple tasks to AI at once

#### 6.1 Multi-Select Mode
- [ ] Add selection state to Orchestrator
- [ ] Checkbox on task cards when in select mode
- [ ] "Select All" in column headers
- [ ] Selection count in header

**Files to modify:**
- `packages/app/src/routes/orchestrate.tsx`
- `packages/app/src/components/orchestrator/TaskColumn.tsx`
- `packages/app/src/components/orchestrator/OrchestratorTaskCard.tsx`

#### 6.2 Bulk Assignment Modal
- [ ] Create `BulkAssignModal` component
- [ ] Show task list with readiness indicators
- [ ] Strategy selector: Analyze all / Start immediately
- [ ] Batch trigger thread creation

**Files to create:**
- `packages/app/src/components/orchestrator/BulkAssignModal.tsx`

### Phase 7: Notifications (P2)

**Goal:** Notify user of important events when not in app

#### 7.1 Browser Notifications
- [ ] Request notification permission
- [ ] Notify on: thread waiting, thread completed, thread failed
- [ ] Click notification → navigate to thread

**Files to create:**
- `packages/app/src/lib/notifications.ts`

**Files to modify:**
- `packages/app/src/routes/__root.tsx` (permission request)

#### 7.2 Notification Settings
- [ ] Add notification preferences in settings
- [ ] Types: waiting, completed, failed
- [ ] Quiet hours

### Phase 8: Knowledge System (P2)

**Goal:** Capture and reuse knowledge from interactions

#### 8.1 Knowledge Capture
- [ ] Create `KnowledgeCapture` component
- [ ] Show after user answers a question
- [ ] Allow editing before save
- [ ] Tag suggestions

**Files to create:**
- `packages/app/src/components/knowledge/KnowledgeCapture.tsx`

#### 8.2 Knowledge Management
- [ ] Create `/knowledge` route
- [ ] List all knowledge items
- [ ] Search and filter
- [ ] Edit and delete

**Files to create:**
- `packages/app/src/routes/knowledge.tsx`
- `packages/app/src/components/knowledge/KnowledgeList.tsx`
- `packages/app/src/components/knowledge/KnowledgeItem.tsx`

#### 8.3 Knowledge Application
- [ ] Include relevant knowledge in AI context
- [ ] Show which knowledge was used

### Phase 9: Polish & Integration (P2)

#### 9.1 Fix Existing Issues
- [ ] Fix: Initial message not sent on thread creation
- [ ] Fix: No confirmation for destructive actions
- [ ] Add loading states throughout

#### 9.2 Keyboard Navigation
- [ ] Arrow keys to navigate board
- [ ] Enter to open task
- [ ] Escape to close modals
- [ ] `A` to assign selected task

#### 9.3 Mobile Responsiveness
- [ ] Responsive board layout
- [ ] Touch-friendly interactions

---

## 8. Open Questions

### Decided

| Question | Decision | Rationale |
|----------|----------|-----------|
| Should AI auto-execute or require approval? | Analyze first by default, option for immediate | Builds trust, matches Devin pattern |
| What columns in Orchestrator? | Planning / Running / Waiting / Done | Maps to thread lifecycle |
| How to show confidence? | 🟢🟠🔴 indicators | Simple, scannable |
| Where does activity feed live? | Tab in Orchestrator | Single place for AI work |

### To Decide

| Question | Options | Recommendation |
|----------|---------|----------------|
| Should label trigger auto-assign? | Yes (like Devin) / No (explicit only) | **Yes** - lowest friction |
| How long to retain activity? | 24h / 7d / Forever | **7d** then archive |
| Should paused threads auto-resume? | After timeout / Never / User choice | **User choice** |
| Plan step granularity? | Fine (each tool call) / Coarse (logical steps) | **Coarse** - easier to review |

---

## Appendix: File Change Summary

### New Files to Create

```
packages/app/src/components/orchestrator/
  AssignToAIModal.tsx
  BulkAssignModal.tsx
  PlanAnalysisCard.tsx
  PlanEditor.tsx
  ExecutionProgress.tsx
  ActivityFeed.tsx

packages/app/src/components/knowledge/
  KnowledgeCapture.tsx
  KnowledgeList.tsx
  KnowledgeItem.tsx

packages/app/src/routes/
  knowledge.tsx

packages/app/src/lib/
  notifications.ts

packages/hub/drizzle/
  0004_add_thread_planning_fields.sql
  0005_add_knowledge_table.sql
```

### Files to Modify

```
packages/hub/src/db/drizzle-schema.ts
packages/app/src/db/schema.ts
packages/app/src/store/zero-schema.ts
packages/app/src/store/zero-queries.ts
packages/app/src/store/zero-mutators.ts
packages/app/src/types/thread.ts
packages/app/src/hooks/use-orchestrator-data.ts
packages/app/src/routes/orchestrate.tsx
packages/app/src/components/orchestrator/OrchestratorTaskCard.tsx
packages/app/src/components/orchestrator/OrchestratorTaskModal.tsx
packages/app/src/components/orchestrator/TaskColumn.tsx
packages/app/src/components/tasks/TodayView.tsx
packages/app/src/components/focus/ThreadPanel.tsx
packages/app/src/commands/groups/global.ts
```

---

## References

- [Devin Linear Integration](https://docs.devin.ai/integrations/linear)
- [Devin Slack Integration](https://docs.devin.ai/integrations/slack)
- [Devin December '24 Update](https://cognition.ai/blog/dec-24-product-update)
- [AI Orchestrator UX Patterns Research](internal)
- [Focus Mode & Orchestrator Design Doc](./focus-orchestrator-design.md)
- [Focus Mode Implementation Plan](./focus-orchestrator-implementation-plan.md)
