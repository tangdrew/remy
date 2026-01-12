/**
 * Chat API - SSE Streaming Endpoint
 *
 * Provides a streaming chat endpoint using Server-Sent Events (SSE).
 *
 * POST /api/chat
 *   Body: { threadId: string, message: string }
 *   Returns: SSE stream with text deltas and completion events
 *
 * This is Phase 2C - a simplified streaming implementation.
 * Future phases will add:
 * - Message parts support
 * - Tool calling
 * - Zero Sync integration
 */

import { asc, eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { nanoid } from 'nanoid'
import { createDrizzleDatabase } from '../../db/drizzle-client'
import { messages, threads } from '../../db/drizzle-schema'
import { type AgentConfig, convertToAIMessages, streamAgentResponse } from '../agent/index'
import { createSSEResponse, createSSEStream } from '../streaming/sse'

// Create database instance
const db = createDrizzleDatabase()

interface ChatRequest {
  threadId?: string
  message: string
  modelId?: string
  systemPrompt?: string
}

/**
 * POST /api/chat
 *
 * Streams AI responses using SSE
 */
export async function chatHandler(c: Context) {
  try {
    const body = (await c.req.json()) as ChatRequest

    if (!body.message || typeof body.message !== 'string') {
      return c.json({ error: 'Message is required' }, 400)
    }

    // Get or create thread
    let threadId = body.threadId
    if (!threadId) {
      // Create new thread
      threadId = nanoid()
      await db.insert(threads).values({
        id: threadId,
        status: 'active',
        source_type: 'web',
        source_id: null,
      })
    }

    // Save user message
    const userMessageId = nanoid()
    await db.insert(messages).values({
      id: userMessageId,
      thread_id: threadId,
      role: 'user',
      content: body.message,
      status: 'completed',
    })

    // Get conversation history
    const history = await db
      .select({
        role: messages.role,
        content: messages.content,
      })
      .from(messages)
      .where(eq(messages.thread_id, threadId))
      .orderBy(asc(messages.created_at))

    // Convert to AI SDK format
    const aiMessages = convertToAIMessages(history)

    // Create assistant message placeholder
    const assistantMessageId = nanoid()
    await db.insert(messages).values({
      id: assistantMessageId,
      thread_id: threadId,
      role: 'assistant',
      content: '',
      status: 'streaming',
    })

    // Create SSE stream
    const sseStream = createSSEStream()
    const writer = sseStream.writable.getWriter()

    // Stream agent response
    ;(async () => {
      try {
        let fullContent = ''

        // Configure agent
        const agentConfig: AgentConfig = {
          modelId: body.modelId,
          systemPrompt: body.systemPrompt,
        }

        // Stream events from agent
        for await (const event of streamAgentResponse(aiMessages, agentConfig)) {
          if (event.type === 'text_delta' && event.delta) {
            fullContent += event.delta
            await writer.write({
              event: 'text',
              data: { delta: event.delta },
            })
          } else if (event.type === 'complete' && event.content) {
            // Update message with final content
            await db
              .update(messages)
              .set({
                content: event.content,
                status: 'completed',
              })
              .where(eq(messages.id, assistantMessageId))

            await writer.write({
              event: 'complete',
              data: {
                messageId: assistantMessageId,
                threadId,
                content: event.content,
              },
            })
          } else if (event.type === 'error') {
            // Update message with error status
            await db
              .update(messages)
              .set({
                status: 'error',
                error: event.error,
              })
              .where(eq(messages.id, assistantMessageId))

            await writer.write({
              event: 'error',
              data: { error: event.error },
            })
          }
        }
      } catch (error) {
        console.error('[chat] Streaming error:', error)

        // Update message to error state
        await db
          .update(messages)
          .set({
            status: 'error',
            error: error instanceof Error ? error.message : 'Unknown error',
          })
          .where(eq(messages.id, assistantMessageId))

        await writer.write({
          event: 'error',
          data: {
            error: error instanceof Error ? error.message : 'Unknown error',
          },
        })
      } finally {
        await writer.close()
      }
    })()

    // Return SSE response
    return createSSEResponse(sseStream.readable)
  } catch (error) {
    console.error('[chat] Request error:', error)
    return c.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    )
  }
}
