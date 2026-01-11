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
        console.log('[mutator.messages.send] tx.mutate.messages exists:', tx.mutate && 'messages' in tx.mutate)

        const {
          threadId,
          content,
          userMessageId,
          assistantMessageId,
          userPartId,
          timestamp,
        } = args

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
})

export type Mutators = typeof mutators
