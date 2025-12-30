/**
 * State Protocol schema tests
 *
 * Tests validate that:
 * 1. Schemas accept valid data
 * 2. Schemas reject invalid data
 * 3. Type inference works correctly
 * 4. State schema is properly configured
 */

import { describe, expect, test } from 'bun:test'
import {
  type ApprovalState,
  type MessageState,
  type ScheduleState,
  type ThreadState,
  type ToolCallState,
  type WorkerState,
  approvalStateSchema,
  messageStateSchema,
  scheduleStateSchema,
  stateSchema,
  threadStateSchema,
  toolCallStateSchema,
  workerStateSchema,
} from './schema'

describe('threadStateSchema', () => {
  test('accepts valid thread data', () => {
    const validThread: ThreadState = {
      id: 'th-123',
      title: 'Test Thread',
      status: 'active',
      source_type: 'user',
      source_id: 'user-456',
      created_at: '2025-12-26T00:00:00.000Z',
      updated_at: '2025-12-26T00:00:00.000Z',
    }

    const result = threadStateSchema.safeParse(validThread)
    expect(result.success).toBe(true)
  })

  test('accepts null values for nullable fields', () => {
    const validThread: ThreadState = {
      id: 'th-123',
      title: null,
      status: 'active',
      source_type: 'schedule',
      source_id: null,
      created_at: '2025-12-26T00:00:00.000Z',
      updated_at: '2025-12-26T00:00:00.000Z',
    }

    const result = threadStateSchema.safeParse(validThread)
    expect(result.success).toBe(true)
  })

  test('rejects missing required fields', () => {
    const invalidThread = {
      id: 'th-123',
      title: 'Test Thread',
      // missing status
      source_type: 'user',
    }

    const result = threadStateSchema.safeParse(invalidThread)
    expect(result.success).toBe(false)
  })

  test('rejects invalid types', () => {
    const invalidThread = {
      id: 123, // should be string
      title: 'Test Thread',
      status: 'active',
      source_type: 'user',
      source_id: null,
      created_at: '2025-12-26T00:00:00.000Z',
      updated_at: '2025-12-26T00:00:00.000Z',
    }

    const result = threadStateSchema.safeParse(invalidThread)
    expect(result.success).toBe(false)
  })
})

describe('messageStateSchema', () => {
  test('accepts valid message data', () => {
    const validMessage: MessageState = {
      id: 'msg-123',
      thread_id: 'th-456',
      role: 'user',
      content: 'Hello, world!',
      created_at: '2025-12-26T00:00:00.000Z',
    }

    const result = messageStateSchema.safeParse(validMessage)
    expect(result.success).toBe(true)
  })

  test('rejects missing required fields', () => {
    const invalidMessage = {
      id: 'msg-123',
      thread_id: 'th-456',
      role: 'user',
      // missing content
    }

    const result = messageStateSchema.safeParse(invalidMessage)
    expect(result.success).toBe(false)
  })
})

describe('toolCallStateSchema', () => {
  test('accepts valid tool call data', () => {
    const validToolCall: ToolCallState = {
      id: 'tc-123',
      thread_id: 'th-456',
      tool: 'bash',
      arguments: '{"command":"ls -la"}',
      worker_id: 'wk-789',
      status: 'completed',
      result: '{"output":"file1.txt\\nfile2.txt"}',
      error: null,
      started_at: '2025-12-26T00:00:00.000Z',
      completed_at: '2025-12-26T00:01:00.000Z',
      created_at: '2025-12-26T00:00:00.000Z',
    }

    const result = toolCallStateSchema.safeParse(validToolCall)
    expect(result.success).toBe(true)
  })

  test('accepts null values for optional fields', () => {
    const pendingToolCall: ToolCallState = {
      id: 'tc-123',
      thread_id: 'th-456',
      tool: 'bash',
      arguments: '{"command":"ls -la"}',
      worker_id: null,
      status: 'pending',
      result: null,
      error: null,
      started_at: null,
      completed_at: null,
      created_at: '2025-12-26T00:00:00.000Z',
    }

    const result = toolCallStateSchema.safeParse(pendingToolCall)
    expect(result.success).toBe(true)
  })

  test('rejects missing required fields', () => {
    const invalidToolCall = {
      id: 'tc-123',
      thread_id: 'th-456',
      // missing tool
      arguments: '{}',
      status: 'pending',
    }

    const result = toolCallStateSchema.safeParse(invalidToolCall)
    expect(result.success).toBe(false)
  })
})

describe('approvalStateSchema', () => {
  test('accepts valid approval data', () => {
    const validApproval: ApprovalState = {
      id: 'ap-123',
      thread_id: 'th-456',
      call_id: 'tc-789',
      tool: 'bash',
      arguments: '{"command":"rm -rf /"}',
      summary: 'Dangerous command - delete root directory',
      status: 'approved',
      decided_by: 'user-001',
      decided_at: '2025-12-26T00:01:00.000Z',
      expires_at: null,
      created_at: '2025-12-26T00:00:00.000Z',
    }

    const result = approvalStateSchema.safeParse(validApproval)
    expect(result.success).toBe(true)
  })

  test('accepts pending approval with null decision fields', () => {
    const pendingApproval: ApprovalState = {
      id: 'ap-123',
      thread_id: 'th-456',
      call_id: 'tc-789',
      tool: 'bash',
      arguments: '{"command":"rm -rf /"}',
      summary: null,
      status: 'pending',
      decided_by: null,
      decided_at: null,
      expires_at: '2025-12-26T01:00:00.000Z',
      created_at: '2025-12-26T00:00:00.000Z',
    }

    const result = approvalStateSchema.safeParse(pendingApproval)
    expect(result.success).toBe(true)
  })

  test('rejects missing required fields', () => {
    const invalidApproval = {
      id: 'ap-123',
      thread_id: 'th-456',
      // missing call_id
      tool: 'bash',
      arguments: '{}',
    }

    const result = approvalStateSchema.safeParse(invalidApproval)
    expect(result.success).toBe(false)
  })
})

describe('workerStateSchema', () => {
  test('accepts valid worker data', () => {
    const validWorker: WorkerState = {
      id: 'wk-123',
      name: 'worker-001',
      secret_hash: 'abc123hash',
      platform: '{"os":"linux","arch":"x64"}',
      capabilities: '["bash","fs"]',
      tools: '{"bash":{"version":"5.0"}}',
      status: 'online',
      last_heartbeat: '2025-12-26T00:00:00.000Z',
      created_at: '2025-12-25T00:00:00.000Z',
    }

    const result = workerStateSchema.safeParse(validWorker)
    expect(result.success).toBe(true)
  })

  test('accepts null values for nullable fields', () => {
    const minimalWorker: WorkerState = {
      id: 'wk-123',
      name: null,
      secret_hash: 'abc123hash',
      platform: null,
      capabilities: null,
      tools: null,
      status: 'offline',
      last_heartbeat: null,
      created_at: '2025-12-25T00:00:00.000Z',
    }

    const result = workerStateSchema.safeParse(minimalWorker)
    expect(result.success).toBe(true)
  })

  test('rejects missing required fields', () => {
    const invalidWorker = {
      id: 'wk-123',
      name: 'worker-001',
      // missing secret_hash
      status: 'online',
    }

    const result = workerStateSchema.safeParse(invalidWorker)
    expect(result.success).toBe(false)
  })
})

describe('scheduleStateSchema', () => {
  test('accepts valid schedule data', () => {
    const validSchedule: ScheduleState = {
      id: 'sch-123',
      name: 'Daily Backup',
      type: 'recurring',
      cron: '0 0 * * *',
      run_at: null,
      enabled: true,
      execution: 'agent',
      prompt: 'Run daily backup',
      thread_title_template: 'Backup {date}',
      allowed_tools: '["bash","fs"]',
      function: null,
      function_config: null,
      timezone: 'UTC',
      next_run_at: '2025-12-27T00:00:00.000Z',
      last_run_at: '2025-12-26T00:00:00.000Z',
      retry_enabled: false,
      max_retries: 3,
      retry_delay_ms: 60000,
      retry_backoff_multiplier: 2.0,
      created_at: '2025-12-25T00:00:00.000Z',
    }

    const result = scheduleStateSchema.safeParse(validSchedule)
    expect(result.success).toBe(true)
  })

  test('accepts null values for nullable fields', () => {
    const minimalSchedule: ScheduleState = {
      id: 'sch-123',
      name: 'Test Schedule',
      type: 'recurring',
      cron: '0 0 * * *',
      run_at: null,
      enabled: false,
      execution: 'agent',
      prompt: 'Do something',
      thread_title_template: null,
      allowed_tools: null,
      function: null,
      function_config: null,
      timezone: 'UTC',
      next_run_at: null,
      last_run_at: null,
      retry_enabled: false,
      max_retries: 3,
      retry_delay_ms: 60000,
      retry_backoff_multiplier: 2.0,
      created_at: '2025-12-25T00:00:00.000Z',
    }

    const result = scheduleStateSchema.safeParse(minimalSchedule)
    expect(result.success).toBe(true)
  })

  test('rejects missing required fields', () => {
    const invalidSchedule = {
      id: 'sch-123',
      name: 'Test Schedule',
      // missing cron
      enabled: true,
      prompt: 'Do something',
    }

    const result = scheduleStateSchema.safeParse(invalidSchedule)
    expect(result.success).toBe(false)
  })

  test('rejects invalid enabled type', () => {
    const invalidSchedule = {
      id: 'sch-123',
      name: 'Test Schedule',
      cron: '0 0 * * *',
      enabled: 'true', // should be boolean
      prompt: 'Do something',
      thread_title_template: null,
      allowed_tools: null,
      next_run_at: null,
      last_run_at: null,
      created_at: '2025-12-25T00:00:00.000Z',
    }

    const result = scheduleStateSchema.safeParse(invalidSchedule)
    expect(result.success).toBe(false)
  })
})

describe('stateSchema', () => {
  test('has all expected collections', () => {
    expect(stateSchema.threads).toBeDefined()
    expect(stateSchema.messages).toBeDefined()
    expect(stateSchema.toolCalls).toBeDefined()
    expect(stateSchema.approvals).toBeDefined()
    expect(stateSchema.workers).toBeDefined()
    expect(stateSchema.schedules).toBeDefined()
  })

  test('threads collection has correct configuration', () => {
    const threadsCollection = stateSchema.threads
    expect(threadsCollection.type).toBe('thread')
    expect(threadsCollection.primaryKey).toBe('id')
    expect(threadsCollection.schema).toBe(threadStateSchema)
  })

  test('messages collection has correct configuration', () => {
    const messagesCollection = stateSchema.messages
    expect(messagesCollection.type).toBe('message')
    expect(messagesCollection.primaryKey).toBe('id')
    expect(messagesCollection.schema).toBe(messageStateSchema)
  })

  test('toolCalls collection has correct configuration', () => {
    const toolCallsCollection = stateSchema.toolCalls
    expect(toolCallsCollection.type).toBe('tool_call')
    expect(toolCallsCollection.primaryKey).toBe('id')
    expect(toolCallsCollection.schema).toBe(toolCallStateSchema)
  })

  test('approvals collection has correct configuration', () => {
    const approvalsCollection = stateSchema.approvals
    expect(approvalsCollection.type).toBe('approval')
    expect(approvalsCollection.primaryKey).toBe('id')
    expect(approvalsCollection.schema).toBe(approvalStateSchema)
  })

  test('workers collection has correct configuration', () => {
    const workersCollection = stateSchema.workers
    expect(workersCollection.type).toBe('worker')
    expect(workersCollection.primaryKey).toBe('id')
    expect(workersCollection.schema).toBe(workerStateSchema)
  })

  test('schedules collection has correct configuration', () => {
    const schedulesCollection = stateSchema.schedules
    expect(schedulesCollection.type).toBe('schedule')
    expect(schedulesCollection.primaryKey).toBe('id')
    expect(schedulesCollection.schema).toBe(scheduleStateSchema)
  })

  test('collection helpers can create insert events', () => {
    const thread: ThreadState = {
      id: 'th-123',
      title: 'Test Thread',
      status: 'active',
      source_type: 'user',
      source_id: null,
      created_at: '2025-12-26T00:00:00.000Z',
      updated_at: '2025-12-26T00:00:00.000Z',
    }

    const event = stateSchema.threads.insert({
      value: thread,
      headers: { txid: 'tx-001' },
    })

    expect(event.type).toBe('thread')
    expect(event.key).toBe('th-123')
    expect(event.value).toEqual(thread)
    expect(event.headers.operation).toBe('insert')
    expect(event.headers.txid).toBe('tx-001')
  })

  test('collection helpers can create update events', () => {
    const oldThread: ThreadState = {
      id: 'th-123',
      title: 'Old Title',
      status: 'active',
      source_type: 'user',
      source_id: null,
      created_at: '2025-12-26T00:00:00.000Z',
      updated_at: '2025-12-26T00:00:00.000Z',
    }

    const newThread: ThreadState = {
      ...oldThread,
      title: 'New Title',
      updated_at: '2025-12-26T00:01:00.000Z',
    }

    const event = stateSchema.threads.update({
      value: newThread,
      oldValue: oldThread,
      headers: { txid: 'tx-002' },
    })

    expect(event.type).toBe('thread')
    expect(event.key).toBe('th-123')
    expect(event.value).toEqual(newThread)
    expect(event.old_value).toEqual(oldThread)
    expect(event.headers.operation).toBe('update')
    expect(event.headers.txid).toBe('tx-002')
  })

  test('collection helpers can create delete events', () => {
    const thread: ThreadState = {
      id: 'th-123',
      title: 'Test Thread',
      status: 'active',
      source_type: 'user',
      source_id: null,
      created_at: '2025-12-26T00:00:00.000Z',
      updated_at: '2025-12-26T00:00:00.000Z',
    }

    const event = stateSchema.threads.delete({
      oldValue: thread,
      headers: { txid: 'tx-003' },
    })

    expect(event.type).toBe('thread')
    expect(event.key).toBe('th-123')
    expect(event.old_value).toEqual(thread)
    expect(event.value).toBeUndefined()
    expect(event.headers.operation).toBe('delete')
    expect(event.headers.txid).toBe('tx-003')
  })
})
