/**
 * Hub-Native Task Tools
 *
 * These tools run directly in the hub with database access.
 * They don't require worker registration since they use the hub's DB directly.
 *
 * This solves the architecture problem where worker-based plugins can't access
 * the hub's database (workers are separate processes).
 */

import type { CreateTaskInput, UpdateTaskInput } from '@remy/core/types'
import type { Tool } from 'ai'
import { tool } from 'ai'
import { z } from 'zod'

import { createTask, getTask, listTasks, type TaskFilters } from '../db/queries/tasks.js'
import {
  updateTaskWithWriteBack,
  completeTask as completeTaskService,
  cancelTask as cancelTaskService,
} from '../services/task-service.js'

/**
 * Create hub-native task tools
 *
 * These tools have direct database access and don't need worker routing.
 * They are merged with worker tools in createWorkerTools().
 */
export function createTaskTools(): Record<string, Tool> {
  return {
    tasks_list: tool({
      description:
        'List tasks with optional filters. Returns tasks sorted by priority and due date.',
      inputSchema: z.object({
        status: z
          .enum(['inbox', 'todo', 'in_progress', 'done', 'cancelled', 'active'])
          .optional()
          .describe('Filter by status. "active" means not done or cancelled.'),
        quadrant: z
          .enum(['do', 'schedule', 'delegate', 'drop'])
          .optional()
          .describe('Filter by Eisenhower quadrant (derived from priority + due date).'),
        due: z
          .enum(['today', 'overdue', 'week', 'upcoming', 'none'])
          .optional()
          .describe('Filter by due date proximity.'),
        project: z.string().optional().describe('Filter by project name.'),
        tag: z.string().optional().describe('Filter by tag.'),
        limit: z.number().optional().describe('Maximum number of tasks to return (default: 20).'),
      }),
      execute: async (args) => {
        const filters: TaskFilters = {
          status: args.status,
          quadrant: args.quadrant,
          due: args.due,
          project: args.project,
          tag: args.tag,
          limit: args.limit ?? 20,
        }

        const tasks = await listTasks(filters)

        return {
          count: tasks.length,
          tasks: tasks.map((task) => ({
            id: task.id,
            title: task.title,
            description: task.description,
            status: task.status,
            priority: task.priority,
            dueAt: task.dueAt?.toISOString(),
            scheduledAt: task.scheduledAt?.toISOString(),
            project: task.project,
            tags: task.tags,
            source: task.source,
            agentActionable: task.agentActionable,
            createdAt: task.createdAt.toISOString(),
            updatedAt: task.updatedAt.toISOString(),
          })),
        }
      },
    }),

    tasks_create: tool({
      description: 'Create a new task. By default, tasks go to inbox status.',
      inputSchema: z.object({
        title: z.string().describe('Task title (required).'),
        description: z.string().optional().describe('Detailed description.'),
        status: z
          .enum(['inbox', 'todo', 'in_progress'])
          .optional()
          .describe('Initial status (default: inbox).'),
        priority: z
          .number()
          .min(0)
          .max(3)
          .optional()
          .describe('0=none, 1=low, 2=medium, 3=high (default: 0).'),
        due_at: z.string().optional().describe('Due date in ISO-8601 format.'),
        scheduled_at: z.string().optional().describe('When to work on this task (ISO-8601).'),
        project: z.string().optional().describe('Project name for grouping.'),
        tags: z.array(z.string()).optional().describe('Tags for categorization.'),
        agent_actionable: z
          .boolean()
          .optional()
          .describe('Whether this task can be executed by an agent (default: false).'),
      }),
      execute: async (args) => {
        const input: CreateTaskInput = {
          title: args.title,
          description: args.description,
          status: args.status ?? 'inbox',
          priority: args.priority ?? 0,
          dueAt: args.due_at ? new Date(args.due_at) : undefined,
          scheduledAt: args.scheduled_at ? new Date(args.scheduled_at) : undefined,
          project: args.project,
          tags: args.tags,
          agentActionable: args.agent_actionable ?? false,
          source: 'agent',
        }

        const task = await createTask(input)

        return {
          success: true,
          task: {
            id: task.id,
            title: task.title,
            status: task.status,
            priority: task.priority,
          },
          message: `Created task: ${task.title} (${task.id})`,
        }
      },
    }),

    tasks_update: tool({
      description: 'Update an existing task. Only provided fields will be changed.',
      inputSchema: z.object({
        id: z.string().describe('Task ID (required).'),
        title: z.string().optional().describe('Task title.'),
        description: z.string().optional().describe('Detailed description.'),
        status: z
          .enum(['inbox', 'todo', 'in_progress', 'done', 'cancelled'])
          .optional()
          .describe('Task status.'),
        priority: z.number().min(0).max(3).optional().describe('0=none, 1=low, 2=medium, 3=high.'),
        due_at: z.string().nullable().optional().describe('Due date (ISO-8601) or null to remove.'),
        scheduled_at: z
          .string()
          .nullable()
          .optional()
          .describe('Scheduled date (ISO-8601) or null to remove.'),
        project: z.string().nullable().optional().describe('Project name or null to remove.'),
        tags: z.array(z.string()).optional().describe('Tags for categorization.'),
      }),
      execute: async (args) => {
        const input: UpdateTaskInput = {
          title: args.title,
          description: args.description,
          status: args.status,
          priority: args.priority,
          dueAt: args.due_at === null ? null : args.due_at ? new Date(args.due_at) : undefined,
          scheduledAt:
            args.scheduled_at === null
              ? null
              : args.scheduled_at
                ? new Date(args.scheduled_at)
                : undefined,
          project: args.project === null ? null : args.project,
          tags: args.tags,
        }

        // Use updateTaskWithWriteBack for Obsidian bidirectional sync
        const task = await updateTaskWithWriteBack(args.id, input)

        if (!task) {
          return {
            success: false,
            error: `Task not found: ${args.id}`,
          }
        }

        return {
          success: true,
          task: {
            id: task.id,
            title: task.title,
            status: task.status,
            priority: task.priority,
          },
          message: `Updated task: ${task.title}`,
        }
      },
    }),

    tasks_complete: tool({
      description:
        'Mark a task as done. This will also update the checkbox in Obsidian if the task originated there.',
      inputSchema: z.object({
        id: z.string().describe('Task ID (required).'),
        notes: z.string().optional().describe('Optional completion notes.'),
      }),
      execute: async (args) => {
        // Use completeTaskService for Obsidian bidirectional sync
        const task = await completeTaskService(args.id, args.notes)

        if (!task) {
          return {
            success: false,
            error: `Task not found: ${args.id}`,
          }
        }

        return {
          success: true,
          task: {
            id: task.id,
            title: task.title,
            status: task.status,
            completedAt: task.completedAt?.toISOString(),
          },
          message: `Completed task: ${task.title}`,
        }
      },
    }),

    tasks_cancel: tool({
      description:
        'Mark a task as cancelled. This will also update the checkbox in Obsidian if the task originated there.',
      inputSchema: z.object({
        id: z.string().describe('Task ID (required).'),
        reason: z.string().optional().describe('Optional cancellation reason.'),
      }),
      execute: async (args) => {
        // Use cancelTaskService for Obsidian bidirectional sync
        const task = await cancelTaskService(args.id, args.reason)

        if (!task) {
          return {
            success: false,
            error: `Task not found: ${args.id}`,
          }
        }

        return {
          success: true,
          task: {
            id: task.id,
            title: task.title,
            status: task.status,
          },
          message: `Cancelled task: ${task.title}`,
        }
      },
    }),
  }
}
