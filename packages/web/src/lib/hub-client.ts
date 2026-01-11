/**
 * Hub API client functions
 * Provides typed interfaces to the Remy hub server
 *
 * Uses shared types from @remy/core to ensure hub/client compatibility.
 * All command types match exactly what the hub expects.
 */

import type {
  ClientCommand,
  CreateHabitInput,
  CreateHabitEntryInput,
  CreateScheduleInput,
  CreateTaskInput,
  Habit,
  HabitEntry,
  Message,
  Schedule,
  Task,
  Thread,
  TopologyData,
  UpdateHabitInput,
  UpdateHabitEntryInput,
  UpdateScheduleInput,
  UpdateTaskInput,
  UpdateWorkerInput,
  Worker,
} from "@remy/core";
import { getHubConfig } from "./config";
import { zero } from "../store/zero";
import {
  createHabit as createHabitMutation,
  updateHabit as updateHabitMutation,
  deleteHabit as deleteHabitMutation,
  upsertHabitEntry as upsertHabitEntryMutation,
  updateHabitEntry as updateHabitEntryMutation,
  deleteHabitEntry as deleteHabitEntryMutation,
  generateHabitEntryId,
} from "./zero-mutations";

const config = getHubConfig();

/**
 * Fetch all threads for the current client
 */
export async function fetchThreads(): Promise<Thread[]> {
  const response = await fetch(
    `${config.hubUrl}/clients/${config.clientId}/threads`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch threads: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle various response formats: [...], { data: [...] }, { threads: [...] }
  const data = (
    Array.isArray(json) ? json : json.threads ?? json.data ?? []
  ) as Array<{
    id: string;
    title: string | null;
    status: string;
    sourceType: string;
    sourceId: string | null;
    createdAt: string;
    updatedAt: string;
  }>;

  // Convert date strings to Date objects
  return data.map((thread: (typeof data)[0]) => ({
    ...thread,
    createdAt: new Date(thread.createdAt),
    updatedAt: new Date(thread.updatedAt),
  })) as Thread[];
}

/** Persisted tool call from the database */
export interface PersistedToolCall {
  id: string;
  threadId: string;
  tool: string;
  arguments: unknown;
  workerId: string | null;
  status: "pending" | "running" | "completed" | "failed";
  result: unknown | null;
  error: unknown | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

/**
 * Fetch all tool calls for a specific thread
 */
export async function fetchToolCalls(
  threadId: string
): Promise<PersistedToolCall[]> {
  const response = await fetch(
    `${config.hubUrl}/threads/${threadId}/tool-calls`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch tool calls: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle various response formats - API may return {} instead of [] for empty
  const rawData = Array.isArray(json) ? json : json.toolCalls ?? json.data;
  const data = (Array.isArray(rawData) ? rawData : []) as Array<{
    id: string;
    threadId: string;
    tool: string;
    arguments: unknown;
    workerId: string | null;
    status: string;
    result: unknown | null;
    error: unknown | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  }>;

  // Convert date strings to Date objects
  return data.map((tc) => ({
    ...tc,
    status: tc.status as PersistedToolCall["status"],
    startedAt: tc.startedAt ? new Date(tc.startedAt) : null,
    completedAt: tc.completedAt ? new Date(tc.completedAt) : null,
    createdAt: new Date(tc.createdAt),
  }));
}

/**
 * Fetch all messages for a specific thread
 */
export async function fetchMessages(threadId: string): Promise<Message[]> {
  const response = await fetch(
    `${config.hubUrl}/threads/${threadId}/messages`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch messages: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle various response formats: [...], { data: [...] }, { messages: [...] }
  const data = (
    Array.isArray(json) ? json : json.messages ?? json.data ?? []
  ) as Array<{
    id: string;
    threadId: string;
    role: string;
    content: string;
    createdAt: string;
  }>;

  // Convert date strings to Date objects
  return data.map((message: (typeof data)[0]) => ({
    ...message,
    createdAt: new Date(message.createdAt),
  })) as Message[];
}

/**
 * Send a typed command to the hub
 *
 * Uses ClientCommand from @remy/core which defines all valid command types.
 * TypeScript will enforce the correct shape for each command type.
 */
export async function sendCommand(command: ClientCommand): Promise<void> {
  const response = await fetch(
    `${config.hubUrl}/clients/${config.clientId}/commands`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to send command: ${response.statusText}`);
  }
}

/**
 * Send a message to a thread
 *
 * If threadId is omitted, a new thread will be created automatically.
 * If content is empty/omitted, only the thread is created (no message).
 */
export async function sendMessage(
  content: string,
  threadId?: string
): Promise<void> {
  return sendCommand({
    type: "message.send",
    content,
    ...(threadId && { threadId }),
  });
}

/**
 * Create a new empty thread
 *
 * Creates a thread without sending an initial message.
 * The user can start a conversation in the new thread.
 * Returns the new thread ID for navigation.
 */
export async function createThread(title?: string): Promise<string> {
  const response = await fetch(
    `${config.hubUrl}/clients/${config.clientId}/commands`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "thread.create",
        ...(title && { title }),
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to create thread: ${response.statusText}`);
  }

  const json = await response.json();
  return json.thread.id;
}

/**
 * Subscribe to real-time updates for a thread
 */
export async function subscribeToThread(threadId: string): Promise<void> {
  return sendCommand({
    type: "thread.subscribe",
    threadId,
  });
}

/**
 * Unsubscribe from real-time updates for a thread
 */
export async function unsubscribeFromThread(threadId: string): Promise<void> {
  return sendCommand({
    type: "thread.unsubscribe",
    threadId,
  });
}

/**
 * Cancel a running thread (stops AI processing)
 */
export async function cancelThread(threadId: string): Promise<void> {
  return sendCommand({
    type: "thread.cancel",
    threadId,
  });
}

/**
 * Rename a thread
 */
export async function renameThread(
  threadId: string,
  title: string
): Promise<void> {
  return sendCommand({
    type: "thread.rename",
    threadId,
    title,
  });
}

/**
 * Delete a thread
 */
export async function deleteThread(threadId: string): Promise<void> {
  return sendCommand({
    type: "thread.delete",
    threadId,
  });
}

/**
 * Resolve an approval request
 */
export async function resolveApproval(
  approvalId: string,
  decision: "approved" | "denied"
): Promise<void> {
  return sendCommand({
    type: "approval.resolve",
    approvalId,
    decision,
  });
}

/**
 * Auth status response from hub
 */
export interface AuthStatus {
  provider: "anthropic";
  authMode: "oauth" | "apiKey";
  modelId: string;
  subscription: {
    type: "claude-max" | "api-key";
    label: string;
  };
}

/**
 * Fetch authentication status from hub
 */
export async function fetchAuthStatus(): Promise<AuthStatus> {
  const response = await fetch(`${config.hubUrl}/auth/status`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch auth status: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Get the URL for SSE event stream
 */
export function getEventsUrl(): string {
  return `${config.hubUrl}/clients/${config.clientId}/events`;
}

/**
 * Trigger agent execution for a thread
 *
 * Called after creating user + assistant messages via Zero mutations.
 * The agent will stream responses via the SSE endpoint.
 *
 * @param threadId - Thread to run agent on
 * @param assistantMessageId - Pre-created assistant message placeholder
 * @param clientId - Client ID for tracking (optional, defaults to configured client)
 */
export async function triggerRun(
  threadId: string,
  assistantMessageId: string,
  clientId?: string
): Promise<void> {
  const response = await fetch(`${config.hubUrl}/threads/${threadId}/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      assistantMessageId,
      clientId: clientId ?? config.clientId,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to trigger run: ${response.statusText} - ${text}`);
  }
}

/**
 * Get the URL for message stream SSE endpoint
 */
export function getMessageStreamUrl(messageId: string): string {
  return `${config.hubUrl}/messages/${messageId}/stream`;
}

/**
 * Get the current client ID
 */
export function getClientId(): string {
  return config.clientId;
}

/**
 * Get the URL for Zero Sync state synchronization
 *
 * Zero Sync uses Postgres + zero-cache for real-time state sync.
 * The stream name is "state:default" which contains all state events.
 */
export function getStreamUrl(): string {
  // Use VITE_STREAM_URL if set, otherwise derive from hub URL
  if (import.meta.env.VITE_STREAM_URL) {
    return import.meta.env.VITE_STREAM_URL;
  }
  throw new Error("VITE_STREAM_URL is not set");
}

/**
 * Fetch all workers
 */
export async function fetchWorkers(): Promise<Worker[]> {
  const response = await fetch(`${config.hubUrl}/workers`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch workers: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle various response formats: [...], { data: [...] }, { workers: [...] }
  // API may return {} instead of [] for empty results
  const rawData = Array.isArray(json) ? json : json.workers ?? json.data;
  const data = (Array.isArray(rawData) ? rawData : []) as Array<{
    id: string;
    name: string | null;
    secretHash: string;
    platform: Worker["platform"];
    capabilities: string[];
    tools: unknown | null;
    status: Worker["status"];
    lastHeartbeat: string | null;
    createdAt: string;
  }>;

  // Convert date strings to Date objects
  return data.map((worker) => ({
    ...worker,
    lastHeartbeat: worker.lastHeartbeat ? new Date(worker.lastHeartbeat) : null,
    createdAt: new Date(worker.createdAt),
  })) as Worker[];
}

/**
 * Update a worker
 */
export async function updateWorker(
  id: string,
  data: UpdateWorkerInput
): Promise<Worker> {
  const response = await fetch(`${config.hubUrl}/workers/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(`Failed to update worker: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle response format
  const worker = (json.worker ?? json.data ?? json) as {
    id: string;
    name: string | null;
    secretHash: string;
    platform: Worker["platform"];
    capabilities: string[];
    tools: unknown | null;
    status: Worker["status"];
    lastHeartbeat: string | null;
    createdAt: string;
  };

  // Convert date strings to Date objects
  return {
    ...worker,
    lastHeartbeat: worker.lastHeartbeat ? new Date(worker.lastHeartbeat) : null,
    createdAt: new Date(worker.createdAt),
  } as Worker;
}

/**
 * Fetch all schedules
 */
export async function fetchSchedules(): Promise<Schedule[]> {
  const response = await fetch(`${config.hubUrl}/schedules`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch schedules: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle various response formats: [...], { data: [...] }, { schedules: [...] }
  // API may return {} instead of [] for empty results
  // biome-ignore lint/suspicious/noExplicitAny: API response parsing
  const rawData = Array.isArray(json)
    ? json
    : (json as any).schedules ?? (json as any).data;
  const data = Array.isArray(rawData) ? rawData : [];

  // Convert each schedule using shared parser
  return data.map((item: unknown) => parseScheduleResponse(item));
}

/**
 * Create a new schedule
 */
export async function createSchedule(
  data: CreateScheduleInput
): Promise<Schedule> {
  const response = await fetch(`${config.hubUrl}/schedules`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(`Failed to create schedule: ${response.statusText}`);
  }

  const json = await response.json();

  return parseScheduleResponse(json);
}

/**
 * Parse schedule response from API into proper Schedule type
 */
function parseScheduleResponse(json: unknown): Schedule {
  // Handle response format - server returns discriminated union
  // biome-ignore lint/suspicious/noExplicitAny: API response parsing
  const raw = (json as any).schedule ?? (json as any).data ?? json;

  // Convert date strings to Date objects and handle discriminated union
  const base = {
    id: raw.id,
    name: raw.name,
    enabled: raw.enabled,
    timezone: raw.timezone ?? "America/New_York",
    nextRunAt: raw.nextRunAt ? new Date(raw.nextRunAt) : null,
    lastRunAt: raw.lastRunAt ? new Date(raw.lastRunAt) : null,
    createdAt: new Date(raw.createdAt),
    retryEnabled: raw.retryEnabled ?? false,
    maxRetries: raw.maxRetries ?? 3,
    retryDelayMs: raw.retryDelayMs ?? 60000,
    retryBackoffMultiplier: raw.retryBackoffMultiplier ?? 2.0,
  };

  const execution = raw.execution ?? "agent";
  const executionFields =
    execution === "agent"
      ? {
          execution: "agent" as const,
          prompt: raw.prompt,
          threadTitleTemplate: raw.threadTitleTemplate ?? null,
          allowedTools: raw.allowedTools ?? [],
        }
      : {
          execution: "function" as const,
          function: raw.function,
          ...(raw.config && { config: raw.config }),
        };

  if (raw.type === "once") {
    return {
      ...base,
      ...executionFields,
      type: "once" as const,
      runAt: new Date(raw.runAt),
    };
  }

  return {
    ...base,
    ...executionFields,
    type: "recurring" as const,
    cron: raw.cron,
  };
}

/**
 * Update a schedule
 */
export async function updateSchedule(
  id: string,
  data: UpdateScheduleInput
): Promise<Schedule> {
  const response = await fetch(`${config.hubUrl}/schedules/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(`Failed to update schedule: ${response.statusText}`);
  }

  const json = await response.json();

  return parseScheduleResponse(json);
}

/**
 * Delete a schedule
 */
export async function deleteSchedule(id: string): Promise<void> {
  const response = await fetch(`${config.hubUrl}/schedules/${id}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to delete schedule: ${response.statusText}`);
  }
}

/**
 * Fetch a single schedule by ID
 */
export async function fetchSchedule(id: string): Promise<Schedule> {
  const response = await fetch(`${config.hubUrl}/schedules/${id}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch schedule: ${response.statusText}`);
  }

  const json = await response.json();

  return parseScheduleResponse(json);
}

/**
 * Fetch execution history (runs) for a schedule
 */
export async function fetchScheduleRuns(
  scheduleId: string
): Promise<import("@remy/core").ScheduleRun[]> {
  const response = await fetch(
    `${config.hubUrl}/schedules/${scheduleId}/runs`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch schedule runs: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle various response formats
  const data = (
    Array.isArray(json) ? json : json.runs ?? json.data ?? []
  ) as Array<{
    id: string;
    scheduleId: string;
    threadId: string | null;
    startedAt: string;
    completedAt: string | null;
    durationMs: number | null;
    status: string;
    errorType: string | null;
    errorMessage: string | null;
    errorStack: string | null;
    attemptNumber: number;
    retryOfRunId: string | null;
    triggeredBy: string;
    scheduledTime: string;
  }>;

  // Convert date strings to Date objects
  return data.map((run) => ({
    ...run,
    startedAt: new Date(run.startedAt),
    completedAt: run.completedAt ? new Date(run.completedAt) : null,
    scheduledTime: new Date(run.scheduledTime),
  })) as import("@remy/core").ScheduleRun[];
}

/**
 * Trigger a schedule to run immediately
 */
export async function triggerSchedule(id: string): Promise<void> {
  const response = await fetch(`${config.hubUrl}/schedules/${id}/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to trigger schedule: ${response.statusText}`);
  }
}

/**
 * Fetch topology data
 */
export async function fetchTopology(): Promise<TopologyData> {
  const response = await fetch(`${config.hubUrl}/topology`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch topology: ${response.statusText}`);
  }

  const json = await response.json();

  // Server returns:
  // {
  //   hub: { uptime, startedAt, version },
  //   connections: { workers: { list: [] }, clients: { list: [] } },
  //   metrics: { totalMessages, ... }
  // }
  //
  // We need to convert to TopologyData structure:
  // {
  //   hub: { id: "hub", stats: { ... } },
  //   nodes: [...],
  //   connections: [...]
  // }

  const raw = json.topology ?? json.data ?? json;

  // Helper types for raw server response
  type EntityList = Array<{
    id: string;
    connectedAt: string;
    messageCount: number;
    lastMessageAt: string | null;
  }>;

  const workers = (raw.connections?.workers?.list || []) as EntityList;
  const clients = (raw.connections?.clients?.list || []) as EntityList;

  // Transform to nodes
  const nodes = [
    ...workers.map((w) => ({
      id: w.id,
      type: "worker" as const,
      status: "online" as const,
      label: `Worker ${w.id.substring(0, 8)}`,
      metadata: {
        connectedAt: new Date(w.connectedAt),
      },
    })),
    ...clients.map((c) => ({
      id: c.id,
      type: "client" as const,
      status: "online" as const,
      label: `Client ${c.id.substring(0, 8)}`,
      metadata: {
        connectedAt: new Date(c.connectedAt),
      },
    })),
  ];

  // Transform to connections
  const connections = [
    ...workers.map((w) => ({
      from: "hub",
      to: w.id,
      status: "active" as const,
      messageCount: w.messageCount,
      lastActivity: w.lastMessageAt ? new Date(w.lastMessageAt) : undefined,
    })),
    ...clients.map((c) => ({
      from: "hub",
      to: c.id,
      status: "active" as const,
      messageCount: c.messageCount,
      lastActivity: c.lastMessageAt ? new Date(c.lastMessageAt) : undefined,
    })),
  ];

  return {
    hub: {
      id: "hub",
      stats: {
        uptime: raw.hub?.uptime || 0,
        totalMessages: raw.metrics?.totalMessages || 0,
        activeThreads: 0, // Not currently exposed by API
      },
    },
    nodes,
    connections,
    timestamp: new Date(),
  };
}

/**
 * Create a new task
 */
export async function createTask(data: CreateTaskInput): Promise<Task> {
  const response = await fetch(`${config.hubUrl}/tasks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(`Failed to create task: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle response format
  const task = (json.task ?? json.data ?? json) as {
    id: string;
    source: string;
    sourceId: string | null;
    title: string;
    description: string | null;
    status: string;
    priority: number;
    dueAt: string | null;
    scheduledAt: string | null;
    project: string | null;
    tags: string[];
    obsidianFile: string | null;
    obsidianLine: number | null;
    obsidianChecksum: string | null;
    obsidianSyncedAt: string | null;
    threadId: string | null;
    agentActionable: boolean;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };

  // Convert date strings to Date objects
  return {
    ...task,
    dueAt: task.dueAt ? new Date(task.dueAt) : null,
    scheduledAt: task.scheduledAt ? new Date(task.scheduledAt) : null,
    obsidianSyncedAt: task.obsidianSyncedAt
      ? new Date(task.obsidianSyncedAt)
      : null,
    completedAt: task.completedAt ? new Date(task.completedAt) : null,
    createdAt: new Date(task.createdAt),
    updatedAt: new Date(task.updatedAt),
  } as Task;
}

/**
 * Update a task
 */
export async function updateTask(
  id: string,
  data: UpdateTaskInput
): Promise<Task> {
  const response = await fetch(`${config.hubUrl}/tasks/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(`Failed to update task: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle response format
  const task = (json.task ?? json.data ?? json) as {
    id: string;
    source: string;
    sourceId: string | null;
    title: string;
    description: string | null;
    status: string;
    priority: number;
    dueAt: string | null;
    scheduledAt: string | null;
    project: string | null;
    tags: string[];
    obsidianFile: string | null;
    obsidianLine: number | null;
    obsidianChecksum: string | null;
    obsidianSyncedAt: string | null;
    threadId: string | null;
    agentActionable: boolean;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };

  // Convert date strings to Date objects
  return {
    ...task,
    dueAt: task.dueAt ? new Date(task.dueAt) : null,
    scheduledAt: task.scheduledAt ? new Date(task.scheduledAt) : null,
    obsidianSyncedAt: task.obsidianSyncedAt
      ? new Date(task.obsidianSyncedAt)
      : null,
    completedAt: task.completedAt ? new Date(task.completedAt) : null,
    createdAt: new Date(task.createdAt),
    updatedAt: new Date(task.updatedAt),
  } as Task;
}

/**
 * Delete a task
 */
export async function deleteTask(id: string): Promise<void> {
  const response = await fetch(`${config.hubUrl}/tasks/${id}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to delete task: ${response.statusText}`);
  }
}

/**
 * Reorder a task in the manual sort order
 * Uses fractional indexing to position the task between two others
 */
export async function reorderTask(
  id: string,
  options: {
    afterTaskId?: string | null;
    beforeTaskId?: string | null;
  }
): Promise<Task> {
  const response = await fetch(`${config.hubUrl}/tasks/${id}/reorder`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      afterTaskId: options.afterTaskId ?? null,
      beforeTaskId: options.beforeTaskId ?? null,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to reorder task: ${response.statusText}`);
  }

  const json = await response.json();

  // Handle response format
  const task = (json.task ?? json.data ?? json) as {
    id: string;
    source: string;
    sourceId: string | null;
    title: string;
    description: string | null;
    status: string;
    priority: number;
    dueAt: string | null;
    scheduledAt: string | null;
    project: string | null;
    tags: string[];
    obsidianFile: string | null;
    obsidianLine: number | null;
    obsidianChecksum: string | null;
    obsidianSyncedAt: string | null;
    threadId: string | null;
    agentActionable: boolean;
    sortOrder: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };

  // Convert date strings to Date objects
  return {
    ...task,
    dueAt: task.dueAt ? new Date(task.dueAt) : null,
    scheduledAt: task.scheduledAt ? new Date(task.scheduledAt) : null,
    obsidianSyncedAt: task.obsidianSyncedAt
      ? new Date(task.obsidianSyncedAt)
      : null,
    completedAt: task.completedAt ? new Date(task.completedAt) : null,
    createdAt: new Date(task.createdAt),
    updatedAt: new Date(task.updatedAt),
  } as Task;
}

/**
 * Tool with access level - returned from tools.list
 */
export interface ToolWithAccessLevel {
  name: string;
  description: string;
  accessLevel: "disabled" | "approval" | "auto";
  annotations?: {
    destructiveHint?: boolean;
    readOnlyHint?: boolean;
  };
}

/**
 * List all available tools with their current access levels
 * @param threadId - Optional thread ID to get thread-specific config
 */
export async function listTools(
  threadId?: string
): Promise<ToolWithAccessLevel[]> {
  // Use sendCommand to send tools.list command
  const response = await fetch(
    `${config.hubUrl}/clients/${config.clientId}/commands`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "tools.list",
        ...(threadId && { threadId }),
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to list tools: ${response.statusText}`);
  }

  const json = await response.json();
  return (json.tools ?? []) as ToolWithAccessLevel[];
}

/**
 * Update a thread's tool configuration
 * @param threadId - Thread ID
 * @param toolConfig - New tool configuration mapping tool names to access levels
 */
export async function updateThreadToolConfig(
  threadId: string,
  toolConfig: Record<string, "disabled" | "approval" | "auto" | "confirmation">
): Promise<void> {
  // Map "confirmation" to "approval" as the backend expects
  const mappedConfig = Object.entries(toolConfig).reduce(
    (acc, [tool, level]) => {
      acc[tool] = level === "confirmation" ? "approval" : level;
      return acc;
    },
    {} as Record<string, "disabled" | "approval" | "auto">
  );

  return sendCommand({
    type: "thread.updateToolConfig",
    threadId,
    toolConfig: mappedConfig,
  });
}

/**
 * Get global tool defaults configuration
 */
export async function getToolDefaults(): Promise<
  Record<string, "disabled" | "approval" | "auto">
> {
  const response = await fetch(
    `${config.hubUrl}/clients/${config.clientId}/commands`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "settings.getToolDefaults",
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to get tool defaults: ${response.statusText}`);
  }

  const json = await response.json();
  return json.toolDefaults ?? {};
}

/**
 * Update global tool defaults configuration
 */
export async function updateToolDefaults(
  toolDefaults: Record<string, "disabled" | "approval" | "auto" | "confirmation">
): Promise<void> {
  // Map "confirmation" to "approval" as the backend expects
  const mappedDefaults = Object.entries(toolDefaults).reduce(
    (acc, [tool, level]) => {
      acc[tool] = level === "confirmation" ? "approval" : level;
      return acc;
    },
    {} as Record<string, "disabled" | "approval" | "auto">
  );

  const response = await fetch(
    `${config.hubUrl}/clients/${config.clientId}/commands`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "settings.updateToolDefaults",
        toolDefaults: mappedDefaults,
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to update tool defaults: ${response.statusText}`);
  }
}

// ============================================================================
// Habit Mutations (Zero-based)
// ============================================================================

/**
 * Create a new habit using Zero mutations
 *
 * Uses Zero custom mutator for optimistic updates.
 * No REST endpoint needed - syncs via Zero.
 *
 * @param input - Habit creation data
 * @returns Habit ID
 */
export async function createHabit(input: CreateHabitInput): Promise<string> {
  // Convert CreateHabitInput to the format expected by the mutation helper
  const mutationInput = {
    id: input.id,
    name: input.name,
    description: input.description,
    frequency: input.frequency,
    trackingType: input.trackingType,
    targetValue: input.targetValue,
    unit: input.unit,
    color: input.color,
    icon: input.icon,
    enabled: input.enabled,
    sortOrder: input.sortOrder,
  };

  return createHabitMutation(zero, mutationInput);
}

/**
 * Update an existing habit using Zero mutations
 *
 * @param id - Habit ID
 * @param updates - Partial habit data to update
 */
export async function updateHabit(
  id: string,
  updates: UpdateHabitInput
): Promise<void> {
  return updateHabitMutation(zero, id, updates);
}

/**
 * Delete a habit using Zero mutations
 *
 * @param id - Habit ID
 */
export async function deleteHabit(id: string): Promise<void> {
  return deleteHabitMutation(zero, id);
}

// ============================================================================
// Habit Entry Mutations (Zero-based)
// ============================================================================

/**
 * Upsert a habit entry (create or update) using Zero mutations
 *
 * Supports backfilling entries for past dates.
 * Uses deterministic IDs to ensure one entry per habit per date.
 *
 * @param input - Habit entry data
 * @returns Entry ID
 */
export async function upsertHabitEntry(
  input: CreateHabitEntryInput
): Promise<string> {
  // Generate deterministic ID if not provided
  const id = input.id ?? generateHabitEntryId(input.habitId, input.date);

  return upsertHabitEntryMutation(
    zero,
    input.habitId,
    input.date,
    input.completed,
    input.value,
    input.notes
  );
}

/**
 * Update an existing habit entry using Zero mutations
 *
 * @param id - Entry ID
 * @param updates - Partial entry data to update
 */
export async function updateHabitEntry(
  id: string,
  updates: UpdateHabitEntryInput
): Promise<void> {
  return updateHabitEntryMutation(zero, id, updates);
}

/**
 * Delete a habit entry using Zero mutations
 *
 * @param id - Entry ID
 */
export async function deleteHabitEntry(id: string): Promise<void> {
  return deleteHabitEntryMutation(zero, id);
}
