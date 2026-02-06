# Approval System Implementation Plan

## Problem

After migrating to Pi for the AI harness, tool calls that require approval get stuck. The agent receives an error message from the permission gate and outputs text like _"I need approval to access your daily notes. Let me wait for those approvals before proceeding."_ but:

1. There's no approval UI in the chat for the user to act on
2. The `resolveApproval()` client function is a stub that throws
3. Even if the user could approve, the agent has already finished — there's no resumption

## Current State

### What exists and works

| Component | Location | Status |
|-----------|----------|--------|
| Approvals DB table | `packages/db/src/schema.ts` | Done |
| Permission service (cascade check) | `packages/app/src/services/permissions.ts` | Done |
| Permission gate in tool executor | `packages/app/src/pi/tool-runtime.ts` | Done |
| Approval CRUD queries | `packages/app/src/db/queries/approvals.ts` | Done |
| Approval decision API | `routes/api/approvals/$approvalId.decide.ts` | Done |
| Approval types + Zero queries | `types/approval.ts`, `hooks/use-approvals.ts` | Done |
| Approval page UI (cards, list, actions) | `components/approvals/*`, `routes/approvals/` | Done |
| Zero mutator `resumeFromWaiting` | `store/zero-mutators.ts:111` | Done |

### What's broken or missing

| Component | Location | Issue |
|-----------|----------|-------|
| `resolveApproval()` | `lib/hub-client.ts:72` | Stub — always throws |
| In-chat approval card | — | Doesn't exist |
| Agent resumption after approval | — | Doesn't exist |
| Resume API endpoint | — | No endpoint to re-run agent for a waiting thread |

## Architecture

### Flow after fix

```
1. Agent calls tool
2. Permission gate blocks → creates approval record → sets thread to waiting
3. Tool returns error to Pi → agent finishes (session ends)
4. Frontend sees thread.status="waiting", waiting_type="approval"
5. Chat UI renders inline ApprovalBanner with pending approvals for the thread
6. User clicks Approve/Deny → calls POST /api/approvals/:id/decide
7. Decision endpoint saves permission, clears waiting state
8. If approved: POST /api/threads/:id/resume triggers a new agent run
   with a synthetic system message like "The user approved tool X. Continue."
9. New agent session picks up conversation history and retries
```

### Key design decision: no mid-session pause

Pi has no mechanism to pause/resume an agent session. The agent session is gone by the time the user sees the approval request. The solution is to **start a fresh agent run** after approval, with the full conversation history (which includes the failed tool call + error). The new agent will see the prior context and retry the tool, which will now pass the permission gate because the approval was saved.

---

## Implementation Steps

### Step 1: Wire up `resolveApproval()` in hub-client

**File:** `packages/app/src/lib/hub-client.ts`

Replace the stub with a `fetch` call to the existing decision endpoint:

```ts
export async function resolveApproval(
  approvalId: string,
  decision: "approved" | "denied",
  rememberScope: RememberScope = "once",
): Promise<{ threadId: string }> {
  const response = await fetch(`/api/approvals/${approvalId}/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision, rememberScope }),
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error || "Failed to resolve approval");
  }
  return response.json();
}
```

This immediately makes the `/approvals` page functional.

### Step 2: Create resume endpoint

**File:** `packages/app/src/routes/api/threads/$threadId.resume.ts`

New endpoint: `POST /api/threads/:threadId/resume`

This endpoint:
1. Validates the thread exists and is in a resumable state (status = "active" after approval cleared it, or we clear it here)
2. Creates a new assistant message placeholder
3. Optionally creates a synthetic system/user message noting what was approved (so the agent has context to retry)
4. Calls `runAgent()` with the thread's existing conversation history
5. Returns `{ ok: true, assistantMessageId }` for SSE streaming

The body accepts:
```ts
{
  reason?: string;  // e.g. "Tool fs_write was approved by user"
}
```

Key considerations:
- Reuse the same pattern as `$threadId.run.ts` (background agent, streaming)
- The resume message should be injected as a user message so the agent sees it in history
- The new agent session will re-read conversation history (including the failed tool call) and can retry

### Step 3: Update approval decision endpoint to trigger resume

**File:** `packages/app/src/routes/api/approvals/$approvalId.decide.ts`

After saving the decision and clearing the waiting state, if the decision is "approved":
- Call the resume endpoint internally (or inline the resume logic)
- This makes approval → resume atomic from the user's perspective

```ts
// After clearing waiting state...
if (decision === "approved") {
  // Trigger resume (fire-and-forget, same pattern as run endpoint)
  fetch(`/api/threads/${approval.thread_id}/resume`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      reason: `User approved tool: ${approval.tool}`,
    }),
  }).catch(err => {
    console.error("[approvals] Failed to trigger resume:", err);
  });
}
```

### Step 4: Add in-chat approval banner

**File:** `packages/app/src/components/chat/ApprovalBanner.tsx` (new)

A component that:
1. Takes `threadId` as prop
2. Uses `useApprovals()` hook to get pending approvals for this thread
3. Renders a compact card with: tool name, summary, Approve/Deny buttons, and a "Remember" dropdown (once/thread/global)
4. On approve/deny: calls `resolveApproval()` from hub-client

Design notes:
- Style it similarly to the existing `AskUserQuestionCard` / `InputRequestCard` pattern
- Show it as a banner at the bottom of the chat (above the input box) when `thread.status === "waiting" && thread.waiting_type === "approval"`
- Alternatively, render it inline where the tool call appears using the `toolCallRenderer` pattern in `ThreadPanel`

### Step 5: Integrate approval banner into ThreadPanel

**File:** `packages/app/src/components/task-details/ThreadPanel.tsx`

The ThreadPanel already handles `waiting` state for questions (`waiting_type === "question"`). Add parallel handling for `waiting_type === "approval"`:

1. Add a `WaitingBanner` or similar for approval state (similar to line 294's existing waiting banner)
2. Use the `toolCallRenderer` callback to detect tool calls that were blocked and render an inline approval card
3. When approval resolves, the resume endpoint triggers a new run automatically

The ThreadPanel already has:
- `thread.status === "waiting"` checks at lines 107, 176, 252, 268, 294, 415
- `onResume` prop for resuming threads
- `WaitingBanner` component for displaying waiting state

Add a new case alongside the existing `waitingType === "question"` and `waitingType === "manual"` handling.

### Step 6: Handle "denied" gracefully

When a tool is denied:
- The approval endpoint already clears the waiting state
- The agent doesn't auto-resume (no retry needed)
- The thread should go back to "active" or "idle" state
- Optionally: resume with a message telling the agent the tool was denied, so it can respond accordingly

### Step 7: Clean up smart defaults

**File:** `packages/app/src/services/permissions.ts`

Currently `getSmartDefault()` returns `"approval"` for almost everything (lines 89-100). This means every single tool call blocks on approval unless explicitly configured. Consider:

- Tools from the local worker with `readOnlyHint: true` should default to `"auto"`
- Core tools (plan step, thread control) should default to `"auto"`
- Only tools with `destructiveHint: true` or unknown tools should default to `"approval"`
- Or: default everything to `"auto"` and let users opt-in to approval for specific tools

This is a UX decision but critical — without it, every tool call blocks and the agent is unusable.

---

## File Change Summary

| File | Change |
|------|--------|
| `lib/hub-client.ts` | Replace `resolveApproval` stub with real fetch call |
| `routes/api/threads/$threadId.resume.ts` | New endpoint for resuming agent after approval |
| `routes/api/approvals/$approvalId.decide.ts` | Trigger resume after approval |
| `components/chat/ApprovalBanner.tsx` | New in-chat approval UI component |
| `components/task-details/ThreadPanel.tsx` | Integrate approval banner for `waiting_type === "approval"` |
| `services/permissions.ts` | Adjust smart defaults so not everything requires approval |
| `app/src/routeTree.gen.ts` | Auto-updated when resume route is added |

## Testing

1. **Manual flow:** Send a message that triggers a tool call → verify approval card appears → approve → verify agent resumes and retries the tool
2. **Deny flow:** Same, but deny → verify thread returns to idle, agent gets denial message
3. **Remember scopes:** Approve with "thread" scope → verify subsequent calls to same tool auto-approve. Same for "global".
4. **Smart defaults:** Verify read-only tools execute without approval prompt
5. **Approvals page:** Verify `/approvals` page can approve/deny and it triggers resume

## Open Questions

1. **Synthetic resume message format:** Should it be a user message or a system-level injection? A user message is simpler (shows in chat history) but slightly misleading. A system injection is cleaner but requires changes to how history is built.
2. **Multiple blocked tools:** If the agent tries 3 tools and all get blocked, we'd have 3 pending approvals. Should the UI batch them? Or does the agent stop after the first blocked tool (current behavior — Pi gets the error and may stop or try another tool)?
3. **Approval notifications:** Should we add a toast/notification when an approval is needed (e.g. if the user is on a different page)? Out of scope for v1 but worth noting.
