# Personal Agent Coordination Spec (PACS) v0.2

## 1. Introduction

### 1.1 Purpose

PACS defines a system for running a personal AI assistant that coordinates tools across multiple devices. The assistant runs centrally on a **Hub**, executes tools on distributed **Workers**, and interacts with users through **Clients**.

### 1.2 Goals

- **Personal**: Runs on your own infrastructure, accesses your local data
- **Distributed**: Tools execute on different devices (laptop, server, phone)
- **Autonomous**: Scheduled automations run without user initiation
- **Safe**: Human-in-the-loop approvals for sensitive operations
- **Interoperable**: Standard interfaces so components can be swapped

### 1.3 Non-Goals (v0.2)

- Multi-user / multi-tenant systems
- Distribution or packaging of tools
- Federated or peer-to-peer topologies

### 1.4 Normative Language

**MUST**, **MUST NOT**, **SHOULD**, **MAY** are used per RFC 2119.

---

## 2. System Model

### 2.1 Roles

**Hub**: The central coordinator that:
- Runs the AI agent (LLM integration)
- Aggregates tools from workers
- Routes tool calls to appropriate workers
- Manages threads, schedules, and approvals
- Stores conversation history

**Worker**: A device that:
- Registers available tools with the hub
- Executes tool calls and returns results
- Runs where the data/capabilities are (e.g., laptop with iMessage, server with vault)

**Client**: A user interface that:
- Sends messages to start or continue conversations
- Displays thread history and agent responses
- Handles approval requests from the hub

### 2.2 Topology

```
                    ┌──────────┐
        ┌──────────►│   Hub    │◄──────────┐
        │           │ (agent)  │           │
        │           └────┬─────┘           │
        │                │                 │
        ▼                ▼                 ▼
   ┌─────────┐     ┌──────────┐     ┌──────────┐
   │ Client  │     │ Worker A │     │ Worker B │
   │ (UI)    │     │ (tools)  │     │ (tools)  │
   └─────────┘     └──────────┘     └──────────┘
```

- Star topology: all components connect to the hub
- Workers and clients only need outbound connectivity to the hub
- No worker-to-worker or client-to-client connections required

### 2.3 Transport

PACS builds on **MCP (Model Context Protocol)** for tool definitions and execution. Components communicate via:

- **MCP over HTTP with SSE** for real-time streaming
- **Durable message streams** for reliability across disconnects

Hub **MUST** support reconnection with offset-based replay so clients and workers can resume after network interruptions.

---

## 3. Tools

### 3.1 Tool Definition

Tools use the MCP tool schema:

```json
{
  "name": "imessage.send",
  "description": "Send an iMessage to a contact",
  "inputSchema": {
    "type": "object",
    "properties": {
      "to": { "type": "string", "description": "Phone number or contact name" },
      "body": { "type": "string", "description": "Message content" }
    },
    "required": ["to", "body"]
  },
  "annotations": {
    "title": "Send iMessage",
    "destructiveHint": true,
    "readOnlyHint": false,
    "idempotentHint": false
  }
}
```

### 3.2 Tool Annotations

Per MCP, tools **SHOULD** include annotations:

| Annotation | Meaning |
|------------|---------|
| `destructiveHint` | May have side effects; hub should consider requiring approval |
| `readOnlyHint` | Only reads data, no side effects |
| `idempotentHint` | Safe to retry without different effect |

Hub **MAY** use these hints to inform approval decisions.

---

## 4. Worker Specification

### 4.1 Worker Registration

A worker **MUST** register with the hub on startup by providing:

```json
{
  "workerId": "wk_macbook",
  "name": "Andrew's MacBook",
  "platform": { "os": "darwin", "arch": "arm64" },
  "capabilities": ["macos:imessage", "macos:calendar", "fs:/Users/andrew"],
  "tools": [
    { "name": "imessage.send", ... },
    { "name": "imessage.read", ... },
    { "name": "calendar.list", ... },
    { "name": "fs.read", ... }
  ]
}
```

### 4.2 Capabilities

Capabilities are opaque strings that describe what a worker can do. The hub uses these for routing.

**Convention** (not required):
- `fs:/path` — filesystem access to path
- `macos:imessage` — macOS iMessage access
- `shell:exec` — can execute shell commands
- `http:outbound` — can make HTTP requests

### 4.3 Heartbeat

Worker **MUST** send periodic heartbeats. Hub **MUST** mark workers as offline after a configurable timeout (default: 60 seconds).

```json
{
  "type": "heartbeat",
  "workerId": "wk_macbook",
  "timestamp": "2025-12-21T08:00:00Z",
  "status": "online"
}
```

### 4.4 Tool Execution

When hub routes a tool call to a worker:

**Request (Hub → Worker):**
```json
{
  "type": "tool.call",
  "callId": "tc_001",
  "tool": "imessage.send",
  "arguments": { "to": "+1234567890", "body": "Hello!" }
}
```

**Response (Worker → Hub):**
```json
{
  "type": "tool.result",
  "callId": "tc_001",
  "result": { "success": true, "messageId": "msg_abc" }
}
```

**Or error:**
```json
{
  "type": "tool.result",
  "callId": "tc_001",
  "error": { "code": "not_found", "message": "Contact not found" }
}
```

### 4.5 Tool Call Cancellation

Hub **MAY** send cancellation for in-progress calls:

```json
{
  "type": "tool.cancel",
  "callId": "tc_001"
}
```

Worker **SHOULD** attempt graceful cancellation and respond with an error result indicating cancellation.

---

## 5. Hub Specification

### 5.1 Hub Responsibilities

A conforming hub **MUST**:

1. Accept worker registrations and maintain worker registry
2. Aggregate tools from all online workers
3. Run an agent loop (LLM + tool calling) for conversations
4. Route tool calls to workers based on capability matching
5. Manage approval flow for sensitive operations
6. Store and serve thread history
7. Execute scheduled automations

### 5.2 Tool Routing

When the agent requests a tool call, hub **MUST**:

1. Find online workers that provide the requested tool
2. If multiple workers provide it, select one (implementation-defined)
3. If no worker provides it, return error to agent

Hub **SHOULD** prefer workers based on:
- Capability match specificity
- Current load / availability
- User-configured preferences

### 5.3 Approval Flow

For tools that require approval (based on hints or hub policy):

1. Hub pauses agent execution
2. Hub emits `approval.requested` to clients
3. Hub waits for client to respond with `approval.resolve`
4. If approved: execute tool call
5. If denied: return denial to agent
6. If timeout: return timeout error to agent

Hub **MAY** implement approval policies (auto-approve, always-ask, etc.) but this is implementation-defined.

### 5.4 Thread Management

Hub **MUST** store conversation threads:

```json
{
  "threadId": "th_001",
  "title": "Morning Digest - Dec 21",
  "createdAt": "2025-12-21T08:00:00Z",
  "source": { "type": "schedule", "scheduleId": "sch_morning" },
  "status": "completed"
}
```

Hub **MUST** provide thread history to clients with resumable streaming.

---

## 6. Client Specification

### 6.1 Client Responsibilities

A conforming client **MUST**:

1. Authenticate with the hub
2. Send user messages to create or continue threads
3. Receive and display thread events (messages, tool calls, results)
4. Handle approval requests and submit user decisions
5. Persist stream offsets for resumption after disconnect

### 6.2 Sending Messages

**Client → Hub:**
```json
{
  "type": "message.send",
  "threadId": "th_001",
  "content": "What's on my calendar today?"
}
```

To start a new thread, omit `threadId` or set to `null`.

### 6.3 Receiving Events

Client subscribes to thread events via streaming. Events include:

| Event Type | Description |
|------------|-------------|
| `message` | User or assistant message |
| `tool.calling` | Agent is calling a tool (for transparency) |
| `tool.result` | Tool execution completed |
| `approval.requested` | Hub needs user approval |
| `approval.resolved` | Approval was granted/denied |
| `thread.completed` | Agent finished responding |
| `thread.error` | Error occurred |

### 6.4 Handling Approvals

When client receives `approval.requested`:

```json
{
  "type": "approval.requested",
  "approvalId": "appr_001",
  "threadId": "th_001",
  "tool": "imessage.send",
  "arguments": { "to": "+1234567890", "body": "Hello!" },
  "summary": "Send iMessage to +1234567890"
}
```

Client **MUST** display this to user and submit response:

```json
{
  "type": "approval.resolve",
  "approvalId": "appr_001",
  "decision": "approved"
}
```

Valid decisions: `approved`, `denied`

---

## 7. Scheduling

### 7.1 Schedule Definition

A schedule defines an automated agent invocation:

```json
{
  "scheduleId": "sch_morning",
  "name": "Morning Digest",
  "cron": "0 8 * * *",
  "enabled": true,
  "prompt": "Generate my morning digest:\n1. Summarize vault changes from last 24h\n2. List today's calendar events\n3. Send digest via iMessage",
  "threadTitle": "Morning Digest - {{date}}",
  "tools": ["fs.read", "fs.search", "calendar.list", "imessage.send"]
}
```

### 7.2 Schedule Fields

| Field | Required | Description |
|-------|----------|-------------|
| `scheduleId` | Yes | Unique identifier |
| `name` | Yes | Human-readable name |
| `cron` | Yes | Cron expression for timing |
| `enabled` | Yes | Whether schedule is active |
| `prompt` | Yes | The prompt to send to the agent |
| `threadTitle` | No | Template for created thread title |
| `tools` | No | Restrict agent to specific tools (default: all available) |

### 7.3 Schedule Execution

When a schedule triggers:

1. Hub creates a new thread with the schedule's prompt
2. Hub runs the agent loop with that prompt
3. Agent can use tools (subject to approval policies)
4. Results are stored in the thread
5. Clients can view the thread like any other

### 7.4 Template Variables

`threadTitle` and `prompt` **MAY** include template variables:

| Variable | Value |
|----------|-------|
| `{{date}}` | Current date (YYYY-MM-DD) |
| `{{datetime}}` | Current datetime (ISO 8601) |
| `{{time}}` | Current time (HH:MM) |

---

## 8. Data Models

### 8.1 Thread

```json
{
  "threadId": "th_001",
  "title": "Morning Digest - 2025-12-21",
  "createdAt": "2025-12-21T08:00:00Z",
  "updatedAt": "2025-12-21T08:02:30Z",
  "source": {
    "type": "schedule",
    "scheduleId": "sch_morning"
  },
  "status": "completed"
}
```

**Source types:** `user` (client-initiated), `schedule` (automation)

**Status values:** `active`, `completed`, `error`, `cancelled`

### 8.2 Message

```json
{
  "messageId": "msg_001",
  "threadId": "th_001",
  "role": "assistant",
  "content": "Here's your morning digest...",
  "createdAt": "2025-12-21T08:01:00Z"
}
```

**Roles:** `user`, `assistant`, `system`

### 8.3 Tool Call Record

```json
{
  "callId": "tc_001",
  "threadId": "th_001",
  "tool": "imessage.send",
  "arguments": { "to": "+1234567890", "body": "..." },
  "workerId": "wk_macbook",
  "status": "completed",
  "result": { "success": true },
  "startedAt": "2025-12-21T08:01:15Z",
  "completedAt": "2025-12-21T08:01:17Z"
}
```

**Status values:** `pending`, `running`, `completed`, `failed`, `cancelled`

### 8.4 Approval

```json
{
  "approvalId": "appr_001",
  "threadId": "th_001",
  "callId": "tc_001",
  "tool": "imessage.send",
  "arguments": { "to": "+1234567890", "body": "..." },
  "summary": "Send iMessage to +1234567890",
  "status": "approved",
  "decidedBy": "client_ios",
  "decidedAt": "2025-12-21T08:01:20Z",
  "createdAt": "2025-12-21T08:01:15Z"
}
```

**Status values:** `pending`, `approved`, `denied`, `expired`

### 8.5 Schedule

See §7.1 for schema.

---

## 9. Error Handling

### 9.1 Worker Unavailable

If a tool call cannot be routed (no online worker):

```json
{
  "type": "tool.result",
  "callId": "tc_001",
  "error": {
    "code": "worker_unavailable",
    "message": "No worker available with capability: macos:imessage"
  }
}
```

Agent receives this error and **SHOULD** adapt (inform user, try alternative).

### 9.2 Tool Execution Error

Worker returns error:

```json
{
  "type": "tool.result",
  "callId": "tc_001",
  "error": {
    "code": "execution_error",
    "message": "Contact not found"
  }
}
```

### 9.3 Approval Denied

```json
{
  "type": "tool.result",
  "callId": "tc_001",
  "error": {
    "code": "approval_denied",
    "message": "User denied approval for imessage.send"
  }
}
```

### 9.4 Approval Expired

If no response within timeout (implementation-defined):

```json
{
  "type": "tool.result",
  "callId": "tc_001",
  "error": {
    "code": "approval_expired",
    "message": "Approval request timed out"
  }
}
```

---

## 10. Security Considerations

### 10.1 Authentication

Hub **MUST** authenticate workers and clients. Recommended approaches:
- Shared secret / API key (simple)
- Mutual TLS (stronger)
- Device pairing flow with one-time codes

### 10.2 Authorization

Hub **SHOULD** scope what each client/worker can do:
- Workers: which tools they can register
- Clients: which threads they can access, whether they can resolve approvals

### 10.3 Transport Security

All connections **SHOULD** use TLS. Exception: local-only deployments (hub and components on same machine) **MAY** use unencrypted localhost connections.

---

## 11. Conformance

### 11.1 Conforming Hub

A conforming hub implementation **MUST**:

- [ ] Accept worker registration with tool definitions
- [ ] Track worker liveness via heartbeat
- [ ] Route tool calls to capable online workers
- [ ] Implement approval flow (request → wait → resolve)
- [ ] Store and stream thread history
- [ ] Execute schedules at specified times
- [ ] Handle worker unavailability gracefully

### 11.2 Conforming Worker

A conforming worker implementation **MUST**:

- [ ] Register tools with hub on startup
- [ ] Send periodic heartbeats
- [ ] Execute tool calls and return results
- [ ] Handle cancellation requests (best effort)

### 11.3 Conforming Client

A conforming client implementation **MUST**:

- [ ] Send messages to hub
- [ ] Receive and display thread events
- [ ] Handle approval requests and submit decisions
- [ ] Resume from last offset after disconnect

---

## Appendix A: Example End-to-End Flow

### Scenario: Scheduled Morning Digest

**Setup:**
- Hub running on home server
- Worker A (MacBook): has `imessage.send`, `calendar.list`
- Worker B (VPS): has `fs.read`, `fs.search` for vault
- Client (iPhone): for approvals and viewing

**Schedule:**
```json
{
  "scheduleId": "sch_morning",
  "cron": "0 8 * * *",
  "prompt": "Generate morning digest and send via iMessage",
  "tools": ["fs.search", "fs.read", "calendar.list", "imessage.send"]
}
```

**Flow:**

1. **08:00:00** — Schedule triggers
   - Hub creates thread "Morning Digest - Dec 21"
   - Hub starts agent with prompt

2. **08:00:01** — Agent decides to search vault
   - Agent: `tools.call("fs.search", {query: "modified:>24h"})`
   - Hub routes to Worker B (has `fs:` capability)
   - Worker B returns file list

3. **08:00:02** — Agent reads files
   - Agent: `tools.call("fs.read", {path: "/vault/notes/..."})`
   - Hub routes to Worker B
   - Worker B returns contents

4. **08:00:03** — Agent checks calendar
   - Agent: `tools.call("calendar.list", {date: "2025-12-21"})`
   - Hub routes to Worker A (has `macos:calendar`)
   - Worker A returns events

5. **08:00:05** — Agent generates digest and wants to send
   - Agent: `tools.call("imessage.send", {to: "+1...", body: "..."})`
   - Hub checks: `destructiveHint: true` → requires approval
   - Hub pauses, emits `approval.requested` to clients

6. **08:00:10** — User approves on iPhone
   - Client sends `approval.resolve` with `approved`
   - Hub routes tool call to Worker A
   - Worker A sends iMessage, returns success

7. **08:00:12** — Agent completes
   - Agent: "Done! Sent your digest via iMessage."
   - Hub marks thread completed

**Thread History:**
```
[system]    Started: Morning Digest
[tool]      fs.search → 3 files found
[tool]      fs.read → contents loaded
[tool]      calendar.list → 2 events today
[assistant] Here's your digest: ...
[approval]  imessage.send → Approved
[tool]      imessage.send → sent
[assistant] Done! Sent your digest via iMessage.
```

---

## Appendix B: Cancellation Flow

**Scenario:** User cancels long-running task

1. User: "Analyze all my notes and build an index"
2. Agent starts, calls `fs.list` (1000+ files)
3. User clicks Cancel in client
4. Client sends: `{"type": "thread.cancel", "threadId": "th_001"}`
5. Hub:
   - Marks thread as `cancelling`
   - Sends `tool.cancel` to worker for in-progress calls
   - Stops agent loop
   - Marks thread as `cancelled`
6. Thread shows: "Cancelled by user (processed 47/1024 files)"

---

## Appendix C: Glossary

| Term | Definition |
|------|------------|
| **Hub** | Central server running the AI agent and coordinating workers |
| **Worker** | Device that executes tools and reports results |
| **Client** | User interface for interacting with the system |
| **Tool** | A function that a worker can execute |
| **Thread** | A conversation or task execution context |
| **Schedule** | Automated trigger for running the agent with a prompt |
| **Approval** | Human confirmation required before executing a tool |

