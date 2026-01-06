/**
 * State Protocol schema for Durable Streams
 *
 * This schema defines the state change event protocol that will be used
 * by both hub and clients for synchronization via Durable Streams.
 *
 * Note: These schemas use snake_case to match the database schema,
 * unlike the camelCase schemas in packages/core/src/schemas/ which are
 * used for API validation.
 */

import { createStateSchema } from '@durable-streams/state'
import { z } from 'zod'

// ============================================================================
// Zod Schemas (Standard Schema compatible)
// ============================================================================

/**
 * Thread state schema
 * Represents a conversation thread
 */
export const threadStateSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  status: z.string(),
  source_type: z.string(),
  source_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

/**
 * Message state schema
 * Represents a message in a thread
 */
export const messageStateSchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  role: z.string(),
  content: z.string(),
  created_at: z.string(),
})

/**
 * Tool call state schema
 * Represents a tool execution request
 */
export const toolCallStateSchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  tool: z.string(),
  arguments: z.string(), // JSON string
  worker_id: z.string().nullable(),
  status: z.string(),
  result: z.string().nullable(), // JSON string
  error: z.string().nullable(), // JSON string
  started_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  created_at: z.string(),
})

/**
 * Approval state schema
 * Represents a pending approval for a tool call
 */
export const approvalStateSchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  call_id: z.string(),
  tool: z.string(),
  arguments: z.string(), // JSON string
  summary: z.string().nullable(),
  status: z.string(),
  decided_by: z.string().nullable(),
  decided_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  created_at: z.string(),
})

/**
 * Worker state schema
 * Represents a registered worker agent
 */
export const workerStateSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  secret_hash: z.string(),
  platform: z.string().nullable(), // JSON string
  capabilities: z.string().nullable(), // JSON array string
  tools: z.string().nullable(), // JSON string
  status: z.string(),
  last_heartbeat: z.string().nullable(),
  created_at: z.string(),
})

/**
 * Schedule state schema
 * Represents a scheduled task (recurring or one-time, agent or function)
 */
export const scheduleStateSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['recurring', 'once']).default('recurring'),
  cron: z.string().nullable(), // Only for recurring schedules
  run_at: z.string().nullable(), // Only for one-time schedules
  enabled: z.boolean(),
  execution: z.enum(['agent', 'function']).default('agent'),
  // Agent-specific fields
  prompt: z.string().nullable(), // Required for agent schedules, null for function schedules
  thread_title_template: z.string().nullable(),
  allowed_tools: z.string().nullable(), // JSON array string
  // Function-specific fields
  function: z.string().nullable(), // Required for function schedules, null for agent schedules
  function_config: z.string().nullable(), // JSON object string
  // Shared fields
  timezone: z.string().default('America/New_York'),
  next_run_at: z.string().nullable(),
  last_run_at: z.string().nullable(),
  // Retry configuration
  retry_enabled: z.boolean().default(false),
  max_retries: z.number().int().default(3),
  retry_delay_ms: z.number().int().default(60000),
  retry_backoff_multiplier: z.number().default(2.0),
  created_at: z.string(),
})

/**
 * Schedule run state schema
 * Represents execution history for a schedule
 */
export const scheduleRunStateSchema = z.object({
  id: z.string(),
  schedule_id: z.string(),
  execution: z.enum(['agent', 'function']).default('agent'),
  thread_id: z.string().nullable(), // Only for agent runs
  result: z.string().nullable(), // JSON-stringified function result, null for agent runs
  started_at: z.string(),
  completed_at: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  status: z.enum(['running', 'completed', 'failed', 'timed_out']),
  error_type: z.string().nullable(),
  error_message: z.string().nullable(),
  error_stack: z.string().nullable(),
  attempt_number: z.number().int().default(1),
  retry_of_run_id: z.string().nullable(),
  triggered_by: z.enum(['cron', 'manual', 'retry']).default('cron'),
  scheduled_time: z.string(),
})

/**
 * Task state schema
 * Represents a personal task
 */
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
  tags: z.string().nullable(), // JSON array string
  obsidian_file: z.string().nullable(),
  obsidian_line: z.number().int().nullable(),
  obsidian_checksum: z.string().nullable(),
  obsidian_synced_at: z.string().nullable(),
  thread_id: z.string().nullable(),
  agent_actionable: z.number().int(), // SQLite boolean (0 or 1)
  sort_order: z.string().nullable(), // Fractional index for manual sorting
  completed_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

// ============================================================================
// State Schema (used by both hub and clients)
// ============================================================================

/**
 * Complete state schema for the Remy system
 *
 * This schema is used by:
 * - Hub: to publish state changes to Durable Streams
 * - Web Client: to create a reactive TanStack DB instance
 * - TUI Client: to create a reactive TanStack DB instance
 *
 * Each collection definition includes:
 * - schema: Zod schema for validation
 * - type: The type field value in change events
 * - primaryKey: The property name that serves as the primary key
 */
export const stateSchema = createStateSchema({
  threads: {
    schema: threadStateSchema,
    type: 'thread',
    primaryKey: 'id',
  },
  messages: {
    schema: messageStateSchema,
    type: 'message',
    primaryKey: 'id',
  },
  toolCalls: {
    schema: toolCallStateSchema,
    type: 'tool_call',
    primaryKey: 'id',
  },
  approvals: {
    schema: approvalStateSchema,
    type: 'approval',
    primaryKey: 'id',
  },
  workers: {
    schema: workerStateSchema,
    type: 'worker',
    primaryKey: 'id',
  },
  schedules: {
    schema: scheduleStateSchema,
    type: 'schedule',
    primaryKey: 'id',
  },
  scheduleRuns: {
    schema: scheduleRunStateSchema,
    type: 'schedule_run',
    primaryKey: 'id',
  },
  tasks: {
    schema: taskStateSchema,
    type: 'task',
    primaryKey: 'id',
  },
})

// ============================================================================
// Type Exports
// ============================================================================

/**
 * Inferred TypeScript types from the state schemas
 */
export type ThreadState = z.infer<typeof threadStateSchema>
export type MessageState = z.infer<typeof messageStateSchema>
export type ToolCallState = z.infer<typeof toolCallStateSchema>
export type ApprovalState = z.infer<typeof approvalStateSchema>
export type WorkerState = z.infer<typeof workerStateSchema>
export type ScheduleState = z.infer<typeof scheduleStateSchema>
export type ScheduleRunState = z.infer<typeof scheduleRunStateSchema>
export type TaskState = z.infer<typeof taskStateSchema>
