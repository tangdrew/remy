/**
 * Zero Custom Mutators
 *
 * Defines write operations for Zero sync.
 * These mutators run on both client (optimistic) and server (authoritative).
 * The same code executes in both environments - tx.mutate works everywhere.
 *
 * Following the zbugs pattern from Rocicorp:
 * - Use defineMutator for individual mutations
 * - Use defineMutators to group related mutations
 * - Use zod/mini for validation
 * - Keep mutations simple and focused
 *
 * @see https://zero.rocicorp.dev/docs/mutators
 * @see https://github.com/rocicorp/mono/tree/main/apps/zbugs
 */

import { defineMutator, defineMutators } from '@rocicorp/zero'
import { z } from 'zod'
import type { Schema } from './zero-schema.generated'

/**
 * Custom mutators for Remy v2
 *
 * These mutators can be shared between client and server.
 * Use tx.mutate for database operations - it works on both sides.
 */
export const mutators = defineMutators({
  thread: {
    /**
     * Create a new thread
     */
    create: defineMutator(
      z.object({
        id: z.string(),
        title: z.string().optional(),
        sourceType: z.enum(['user', 'schedule']),
        sourceId: z.string().optional(),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.threads.insert({
          id: args.id,
          title: args.title,
          source_type: args.sourceType,
          source_id: args.sourceId,
          status: 'active',
          created_at: args.createdAt,
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Update thread title
     */
    updateTitle: defineMutator(
      z.object({
        id: z.string(),
        title: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.threads.update({
          id: args.id,
          title: args.title,
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Complete a thread
     */
    complete: defineMutator(
      z.object({
        id: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.threads.update({
          id: args.id,
          status: 'completed',
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Delete a thread
     */
    delete: defineMutator(z.string(), async ({ tx, args: id }) => {
      await tx.mutate.threads.delete({ id })
    }),
  },

  message: {
    /**
     * Create a new message
     * Also updates the thread's updated_at timestamp
     */
    create: defineMutator(
      z.object({
        id: z.string(),
        threadId: z.string(),
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string(),
        createdAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.messages.insert({
          id: args.id,
          thread_id: args.threadId,
          role: args.role,
          content: args.content,
          status: 'completed',
          created_at: args.createdAt,
        })

        // Update thread's updated_at
        await tx.mutate.threads.update({
          id: args.threadId,
          updated_at: args.createdAt,
        })
      }
    ),
  },

  task: {
    /**
     * Create a new task
     */
    create: defineMutator(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string().optional(),
        status: z.enum(['inbox', 'today', 'anytime', 'someday', 'logbook']),
        priority: z.number(),
        sortOrder: z.string(),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.tasks.insert({
          id: args.id,
          title: args.title,
          description: args.description,
          status: args.status,
          priority: args.priority,
          sort_order: args.sortOrder,
          created_at: args.createdAt,
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Update a task
     */
    update: defineMutator(
      z.object({
        id: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
        status: z.enum(['inbox', 'today', 'anytime', 'someday', 'logbook']).optional(),
        priority: z.number().optional(),
        sortOrder: z.string().optional(),
        dueAt: z.number().nullable().optional(),
        scheduledAt: z.number().nullable().optional(),
        project: z.string().nullable().optional(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        const update: Record<string, unknown> = {
          id: args.id,
          updated_at: args.updatedAt,
        }

        if (args.title !== undefined) update.title = args.title
        if (args.description !== undefined) update.description = args.description
        if (args.status !== undefined) update.status = args.status
        if (args.priority !== undefined) update.priority = args.priority
        if (args.sortOrder !== undefined) update.sort_order = args.sortOrder
        if (args.dueAt !== undefined) update.due_at = args.dueAt
        if (args.scheduledAt !== undefined) update.scheduled_at = args.scheduledAt
        if (args.project !== undefined) update.project = args.project

        await tx.mutate.tasks.update(update)
      }
    ),

    /**
     * Complete a task (moves to logbook)
     */
    complete: defineMutator(
      z.object({
        id: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.tasks.update({
          id: args.id,
          status: 'logbook',
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Delete a task
     */
    delete: defineMutator(z.string(), async ({ tx, args: id }) => {
      await tx.mutate.tasks.delete({ id })
    }),
  },

  habit: {
    /**
     * Create a new habit
     */
    create: defineMutator(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.string().optional(),
        frequency: z.enum(['daily', 'weekly', 'monthly']),
        targetCount: z.number(),
        color: z.string().optional(),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habits.insert({
          id: args.id,
          name: args.name,
          description: args.description,
          frequency_type: args.frequency,
          target_value: args.targetCount,
          color: args.color,
          enabled: true,
          created_at: args.createdAt,
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Create or update a habit entry (check-in)
     * Uses deterministic ID to ensure one entry per habit per date
     */
    checkin: defineMutator(
      z.object({
        id: z.string(),
        habitId: z.string(),
        date: z.string(),
        count: z.number(),
        note: z.string().optional(),
        createdAt: z.number(),
      }),
      async ({ tx, args }) => {
        // Upsert: delete then insert
        await tx.mutate.habitEntries.delete({ id: args.id })
        await tx.mutate.habitEntries.insert({
          id: args.id,
          habit_id: args.habitId,
          date: args.date,
          value: args.count,
          notes: args.note,
          completed: args.count > 0,
          created_at: args.createdAt,
        })
      }
    ),

    /**
     * Archive a habit
     */
    archive: defineMutator(
      z.object({
        id: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habits.update({
          id: args.id,
          enabled: false,
          updated_at: args.updatedAt,
        })
      }
    ),
  },

  approval: {
    /**
     * Resolve an approval (approve or deny)
     */
    resolve: defineMutator(
      z.object({
        id: z.string(),
        decision: z.enum(['approved', 'denied']),
        decidedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.approvals.update({
          id: args.id,
          status: args.decision,
          decided_at: args.decidedAt,
        })
      }
    ),
  },

  schedule: {
    /**
     * Create a new schedule
     */
    create: defineMutator(
      z.object({
        id: z.string(),
        name: z.string(),
        cron: z.string(),
        prompt: z.string(),
        titleTemplate: z.string().optional(),
        timezone: z.string(),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.schedules.insert({
          id: args.id,
          name: args.name,
          cron: args.cron,
          function: 'chat',
          function_config: {
            prompt: args.prompt,
            title_template: args.titleTemplate,
          },
          enabled: true,
          timezone: args.timezone,
          created_at: args.createdAt,
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Toggle schedule enabled/disabled
     */
    toggle: defineMutator(
      z.object({
        id: z.string(),
        enabled: z.boolean(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.schedules.update({
          id: args.id,
          enabled: args.enabled,
          updated_at: args.updatedAt,
        })
      }
    ),

    /**
     * Delete a schedule
     */
    delete: defineMutator(z.string(), async ({ tx, args: id }) => {
      await tx.mutate.schedules.delete({ id })
    }),
  },
})

export type Mutators = typeof mutators
