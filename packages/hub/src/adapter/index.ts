/**
 * OpenCode Adapter - Bridge between OpenCode SDK and Remy systems
 *
 * Provides a high-level interface for:
 * - Running conversations via OpenCode backend
 * - Syncing OpenCode sessions to LiveStore threads
 * - Forwarding OpenCode events to clients via SSE
 */

import {
  createOpencodeClient as createSdkClient,
  type OpencodeClient as SdkClient,
} from '@opencode-ai/sdk'
import type { Store } from '../db/client.js'
import type { StreamManager } from '../streams/index.js'
import type { OpencodeConfig } from './config.js'
import { createConfig } from './config.js'
import { bridgeEvents, bridgeEventsForClient } from './event-bridge.js'
import { getSessionForThread, linkSessionToThread, syncMessage } from './session-sync.js'

/**
 * Re-export the SDK client type
 */
export type OpencodeClient = SdkClient

/**
 * OpenCode adapter interface
 */
export interface OpencodeAdapter {
  /** Underlying OpenCode client */
  client: OpencodeClient

  /** Run a new conversation turn (send user message, get assistant response) */
  runConversation(threadId: string, userMessage: string): Promise<string>

  /** Continue an existing conversation */
  continueConversation(threadId: string): Promise<string>

  /** Cancel a running conversation */
  cancelConversation(threadId: string): Promise<void>

  /** Get or create OpenCode session for a thread */
  getOrCreateSession(threadId: string): Promise<string>
}

/**
 * Create an OpenCode adapter instance
 *
 * @param db - Database instance for storing session mappings
 * @param streamManager - StreamManager for publishing events to clients
 * @param config - OpenCode configuration
 * @returns OpencodeAdapter instance
 */
export async function createOpencodeAdapter(
  store: Store,
  streamManager: StreamManager,
  config: OpencodeConfig
): Promise<OpencodeAdapter> {
  const fullConfig = createConfig(config)
  const client = createSdkClient({
    baseUrl: fullConfig.baseUrl,
  })

  // Helper function to get or create session
  const getOrCreateSession = async (threadId: string): Promise<string> => {
    // Check if session already exists
    let sessionId = await getSessionForThread(store, threadId)

    if (!sessionId) {
      // Create new OpenCode session
      const result = await client.session.create({
        body: { title: threadId },
      })

      if (result.error) {
        throw new Error(`Failed to create session: ${JSON.stringify(result.error)}`)
      }

      const session = result.data
      sessionId = session.id

      // Link to thread
      await linkSessionToThread(store, threadId, sessionId)

      if (fullConfig.verbose) {
        console.log(`[OpencodeAdapter] Created session ${sessionId} for thread ${threadId}`)
      }
    }

    return sessionId
  }

  return {
    client,

    async getOrCreateSession(threadId: string): Promise<string> {
      return getOrCreateSession(threadId)
    },

    async runConversation(threadId: string, userMessage: string): Promise<string> {
      console.log(`[OpencodeAdapter] runConversation called for thread ${threadId}`)

      // Get or create OpenCode session
      const sessionId = await getOrCreateSession(threadId)
      console.log(`[OpencodeAdapter] Got session ${sessionId} for thread ${threadId}`)

      try {
        // Send user message and get response
        console.log(`[OpencodeAdapter] Calling session.prompt for session ${sessionId}...`)
        const result = await client.session.prompt({
          path: { id: sessionId },
          body: {
            model: {
              providerID: 'anthropic',
              modelID: 'claude-haiku-4-5-20251001',
            },
            parts: [{ type: 'text' as const, text: userMessage }],
          },
        })
        console.log(`[OpencodeAdapter] session.prompt returned, error=${!!result.error}`)

        if (result.error) {
          console.error(`[OpencodeAdapter] Prompt error:`, result.error)
          throw new Error(`Prompt failed: ${JSON.stringify(result.error)}`)
        }

        const message = result.data
        console.log(`[OpencodeAdapter] Got message response:`, message ? 'yes' : 'no')

        // Check for errors in the message info
        const messageError = (message?.info as any)?.error
        if (messageError) {
          console.error(
            `[OpencodeAdapter] LLM returned error:`,
            messageError.name,
            messageError.data?.message || JSON.stringify(messageError)
          )

          // Publish error event to clients instead of empty message
          const clients = streamManager.getConnectedEntities().filter((e) => e.type === 'client')
          for (const client of clients) {
            streamManager.publish('client', client.id, {
              type: 'error',
              message: messageError.data?.message || `LLM error: ${messageError.name}`,
              threadId,
            })
            streamManager.publish('client', client.id, {
              type: 'thread.completed',
              threadId,
            })
          }
          return ''
        }

        // Extract assistant response text (same logic as syncMessage)
        // Filter for text parts with actual content, then join them
        const textParts = (message?.parts || []).filter((p: any) => p.type === 'text' && p.text)
        const responseText = textParts.map((p: any) => p.text).join('\n')

        // Map SDK response to our message format and sync + publish
        console.log(
          `[OpencodeAdapter] Checking message structure: info=${!!message?.info}, parts=${!!message?.parts}`
        )
        if (message?.info && message?.parts) {
          const { generateMessageId } = await import('@remy/core')
          const messageId = generateMessageId()
          console.log(`[OpencodeAdapter] Generated messageId: ${messageId}`)

          // Sync result to database
          const synced = await syncMessage(store, threadId, {
            id: messageId,
            role: 'assistant' as const,
            parts: message.parts,
          })
          console.log(`[OpencodeAdapter] Synced message to database: ${synced}`)

          // Publish assistant message to all connected clients
          const clients = streamManager.getConnectedEntities().filter((e) => e.type === 'client')
          console.log(`[OpencodeAdapter] Found ${clients.length} connected client(s)`)

          for (const client of clients) {
            console.log(`[OpencodeAdapter] Publishing to client: ${client.id}`)
            streamManager.publish('client', client.id, {
              type: 'message',
              message: {
                id: messageId,
                threadId,
                role: 'assistant',
                content: responseText,
                createdAt: new Date(),
              },
            })
          }

          console.log(
            `[OpencodeAdapter] Published assistant message to ${clients.length} client(s)`
          )
        } else {
          console.log(`[OpencodeAdapter] Message structure check failed, not publishing`)
        }

        // Notify clients that the thread conversation is complete
        const allClients = streamManager.getConnectedEntities().filter((e) => e.type === 'client')
        for (const client of allClients) {
          streamManager.publish('client', client.id, {
            type: 'thread.completed',
            threadId,
          })
        }

        if (fullConfig.verbose) {
          console.log(`[OpencodeAdapter] Conversation completed for thread ${threadId}`)
        }

        return responseText
      } catch (error) {
        console.error(`[OpencodeAdapter] Error in runConversation for thread ${threadId}:`, error)
        throw error
      }
    },

    async continueConversation(threadId: string): Promise<string> {
      // Get existing session
      const sessionId = await getSessionForThread(store, threadId)

      if (!sessionId) {
        throw new Error(
          `No OpenCode session found for thread ${threadId}. Create one first with runConversation().`
        )
      }

      try {
        // Continue the conversation (send empty prompt to continue)
        const result = await client.session.prompt({
          path: { id: sessionId },
          body: { parts: [] },
        })

        if (result.error) {
          throw new Error(`Continue failed: ${JSON.stringify(result.error)}`)
        }

        const message = result.data

        // Map SDK response to our message format
        if (message?.info && message?.parts) {
          const mappedMessage = {
            id: message.info.id,
            role: 'assistant' as const,
            parts: message.parts,
          }
          // Sync result to database
          await syncMessage(store, threadId, mappedMessage)
        }

        // Extract response
        const textPart = message?.parts?.find((p: any) => p.type === 'text')
        return (textPart as any)?.text || ''
      } catch (error) {
        console.error(
          `[OpencodeAdapter] Error in continueConversation for thread ${threadId}:`,
          error
        )
        throw error
      }
    },

    async cancelConversation(threadId: string): Promise<void> {
      const sessionId = await getSessionForThread(store, threadId)

      if (sessionId) {
        try {
          const result = await client.session.abort({
            path: { id: sessionId },
          })

          if (result.error) {
            throw new Error(`Abort failed: ${JSON.stringify(result.error)}`)
          }

          if (fullConfig.verbose) {
            console.log(`[OpencodeAdapter] Cancelled conversation for thread ${threadId}`)
          }
        } catch (error) {
          console.error(`[OpencodeAdapter] Error cancelling conversation:`, error)
          throw error
        }
      }
    },
  }
}

/**
 * Export all adapter components
 */
export type { OpencodeConfig } from './config.js'
export { createConfig, DEFAULT_CONFIG } from './config.js'
export { bridgeEvents, bridgeEventsForClient } from './event-bridge.js'
export {
  getSessionForThread,
  getThreadForSession,
  linkSessionToThread,
  syncMessage,
  syncMessages,
  unlinkSession,
} from './session-sync.js'
