/**
 * Zero Custom Mutators
 *
 * Defines write operations for Zero sync.
 * These mutators run on both client (optimistic) and server (authoritative).
 * The same code executes in both environments - tx.mutate works everywhere.
 *
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import { defineMutator, defineMutators } from '@rocicorp/zero'
import { z } from 'zod'
import type { Schema } from './zero-schema.generated'

/**
 * Custom mutators for Remy
 *
 * These mutators can be shared between client and server.
 * Use tx.mutate for database operations - it works on both sides.
 */
export const mutators = defineMutators({
  messages: {
    /**
     * Send a message and create assistant placeholder
     *
     * Creates:
     * 1. User message with status 'completed'
     * 2. User text part with content
     * 3. Assistant message placeholder with status 'streaming'
     *
     * Client must provide all IDs upfront so it knows them for subsequent operations.
     */
    send: defineMutator(
      z.object({
        threadId: z.string(),
        content: z.string(),
        userMessageId: z.string(),
        assistantMessageId: z.string(),
        userPartId: z.string(),
        timestamp: z.number(),
      }),
      async ({ tx, args }) => {
        console.log('[mutator.messages.send] Starting mutation with args:', args)
        console.log('[mutator.messages.send] tx type:', typeof tx)
        console.log('[mutator.messages.send] tx.mutate exists:', 'mutate' in tx)
        console.log(
          '[mutator.messages.send] tx.mutate.messages exists:',
          tx.mutate && 'messages' in tx.mutate
        )

        const { threadId, content, userMessageId, assistantMessageId, userPartId, timestamp } = args

        // Insert user message
        console.log('[mutator.messages.send] Inserting user message:', userMessageId)
        await tx.mutate.messages.insert({
          id: userMessageId,
          thread_id: threadId,
          role: 'user',
          content: '', // Content stored in parts
          status: 'completed',
          created_at: timestamp,
        })

        console.log('[mutator.messages.send] User message inserted')

        // Insert user message text part
        console.log('[mutator.messages.send] Inserting user message part:', userPartId)
        await tx.mutate.messageParts.insert({
          id: userPartId,
          message_id: userMessageId,
          part_index: 0,
          type: 'text',
          status: 'completed',
          content: content,
          created_at: timestamp,
        })
        console.log('[mutator.messages.send] User message part inserted')

        // Insert assistant message placeholder
        console.log('[mutator.messages.send] Inserting assistant message:', assistantMessageId)
        await tx.mutate.messages.insert({
          id: assistantMessageId,
          thread_id: threadId,
          role: 'assistant',
          content: '', // Content will be streamed via SSE
          status: 'streaming',
          created_at: timestamp + 1, // Slightly after user message for ordering
        })
        console.log('[mutator.messages.send] Assistant message inserted - mutation complete')
      }
    ),
  },
  habits: {
    /**
     * Create a new habit
     */
    create: defineMutator(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.string().optional(),
        frequency_type: z.string(),
        frequency_count: z.number().optional(),
        frequency_period: z.string().optional(),
        tracking_type: z.string().optional(),
        target_value: z.number().optional(),
        unit: z.string().optional(),
        color: z.string().optional(),
        icon: z.string().optional(),
        enabled: z.boolean().optional(),
        sort_order: z.string().optional(),
        timestamp: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habits.insert({
          id: args.id,
          name: args.name,
          description: args.description,
          frequency_type: args.frequency_type,
          frequency_count: args.frequency_count,
          frequency_period: args.frequency_period,
          tracking_type: args.tracking_type,
          target_value: args.target_value,
          unit: args.unit,
          color: args.color,
          icon: args.icon,
          enabled: args.enabled,
          sort_order: args.sort_order,
          created_at: args.timestamp,
          updated_at: args.timestamp,
        })
      }
    ),

    /**
     * Update an existing habit
     */
    update: defineMutator(
      z.object({
        id: z.string(),
        name: z.string().optional(),
        description: z.string().optional(),
        frequency_type: z.string().optional(),
        frequency_count: z.number().optional(),
        frequency_period: z.string().optional(),
        tracking_type: z.string().optional(),
        target_value: z.number().optional(),
        unit: z.string().optional(),
        color: z.string().optional(),
        icon: z.string().optional(),
        enabled: z.boolean().optional(),
        sort_order: z.string().optional(),
        timestamp: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habits.update({
          id: args.id,
          name: args.name,
          description: args.description,
          frequency_type: args.frequency_type,
          frequency_count: args.frequency_count,
          frequency_period: args.frequency_period,
          tracking_type: args.tracking_type,
          target_value: args.target_value,
          unit: args.unit,
          color: args.color,
          icon: args.icon,
          enabled: args.enabled,
          sort_order: args.sort_order,
          updated_at: args.timestamp,
        })
      }
    ),

    /**
     * Delete a habit
     */
    delete: defineMutator(
      z.object({
        id: z.string(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habits.delete({ id: args.id })
      }
    ),
  },
  habitEntries: {
    /**
     * Upsert a habit entry (create or update by date)
     * Supports backfilling entries for past dates
     */
    upsert: defineMutator(
      z.object({
        id: z.string(),
        habit_id: z.string(),
        date: z.string(), // ISO date string (YYYY-MM-DD)
        completed: z.boolean().optional(),
        value: z.number().optional(), // Float numeric value
        notes: z.string().optional(),
        timestamp: z.number(),
      }),
      async ({ tx, args }) => {
        // Try to update first, if not found, insert
        // Zero doesn't have native upsert, so we use update with fallback to insert
        try {
          await tx.mutate.habitEntries.update({
            id: args.id,
            habit_id: args.habit_id,
            date: args.date,
            completed: args.completed,
            value: args.value,
            notes: args.notes,
          })
        } catch {
          // If update fails (entry doesn't exist), insert instead
          await tx.mutate.habitEntries.insert({
            id: args.id,
            habit_id: args.habit_id,
            date: args.date,
            completed: args.completed,
            value: args.value,
            notes: args.notes,
            created_at: args.timestamp,
          })
        }
      }
    ),

    /**
     * Update an existing habit entry
     */
    update: defineMutator(
      z.object({
        id: z.string(),
        completed: z.boolean().optional(),
        value: z.number().optional(), // Float numeric value
        notes: z.string().optional(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habitEntries.update({
          id: args.id,
          completed: args.completed,
          value: args.value,
          notes: args.notes,
        })
      }
    ),

    /**
     * Delete a habit entry
     */
    delete: defineMutator(
      z.object({
        id: z.string(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habitEntries.delete({ id: args.id })
      }
    ),
  },
})

export type Mutators = typeof mutators
