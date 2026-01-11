/**
 * Zero Mutations for Remy Web Client
 *
 * Client-side mutations using Zero custom mutators.
 * These provide optimistic updates that sync to the server.
 *
 * Uses the mutator registry pattern:
 * - mutators.messages.send({...}) returns a MutateRequest
 * - zero.mutate(request) executes the mutation
 *
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import type { Zero } from "@rocicorp/zero"
import type { Schema } from "../../../hub/src/db/zero-schema.generated"
import { mutators, type Mutators } from "../../../hub/src/db/zero-mutators"

// Type-safe Zero client that has mutators registered
type ZeroWithMutators = Zero<Schema, Mutators>

/**
 * Generate a unique ID with the given prefix
 * Uses crypto.randomUUID for browser compatibility
 * @param prefix - The prefix to use (e.g., 'msg', 'part')
 * @returns A unique ID string like 'msg_abc123...'
 */
export function generateId(prefix: string): string {
  // Use crypto.randomUUID and strip hyphens for compact IDs
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
}

/**
 * Send a message and create assistant placeholder
 *
 * Uses Zero custom mutator to:
 * 1. Create user message with status 'completed'
 * 2. Create user text part with content
 * 3. Create assistant message placeholder with status 'streaming'
 *
 * After calling this, the client should:
 * 1. POST /threads/:id/run with assistantMessageId
 * 2. The useMessageStream hook will connect to SSE automatically
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param threadId - Thread ID to add messages to
 * @param content - User message content
 * @returns Object with userMessageId and assistantMessageId
 */
export async function sendMessage(
  zero: ZeroWithMutators,
  threadId: string,
  content: string
): Promise<{ userMessageId: string; assistantMessageId: string }> {
  // Generate IDs upfront so we can return them
  const userMessageId = generateId('msg')
  const assistantMessageId = generateId('msg')
  const userPartId = generateId('part')
  const timestamp = Date.now()

  // Create the mutation request from the mutator registry
  const mutateRequest = mutators.messages.send({
    threadId,
    content,
    userMessageId,
    assistantMessageId,
    userPartId,
    timestamp,
  })

  // Execute the mutation (type-safe: requires Zero<Schema, Mutators>)
  await zero.mutate(mutateRequest)

  return { userMessageId, assistantMessageId }
}
