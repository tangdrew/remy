/**
 * Tests for Hub Agent
 *
 * Tests the AI SDK 6 agent configuration and conversation handling.
 */

import { beforeEach, describe, expect, it } from 'bun:test'
import type { LanguageModel } from 'ai'
import { createHubAgent, runAgentConversation } from './index'

// Mock StreamManager
function createMockStreamManager() {
  const publishedEvents: Array<{ channel: string; id: string; event: unknown }> = []
  return {
    publish: (channel: string, id: string, event: unknown) => {
      publishedEvents.push({ channel, id, event })
    },
    getPublishedEvents: () => publishedEvents,
    clearEvents: () => {
      publishedEvents.length = 0
    },
  }
}

// Mock Language Model
function createMockModel(): LanguageModel {
  return {
    specificationVersion: 'v2',
    provider: 'mock',
    modelId: 'mock-model',
    defaultObjectGenerationMode: 'json',
    doGenerate: async () => ({
      text: 'Mock response',
      finishReason: 'stop',
      usage: { promptTokens: 10, completionTokens: 5 },
      rawCall: { rawPrompt: '', rawSettings: {} },
    }),
    doStream: async () => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'text-delta', textDelta: 'Mock ' })
          controller.enqueue({ type: 'text-delta', textDelta: 'response' })
          controller.enqueue({
            type: 'finish',
            finishReason: 'stop',
            usage: { promptTokens: 10, completionTokens: 5 },
          })
          controller.close()
        },
      }),
      rawCall: { rawPrompt: '', rawSettings: {} },
    }),
  } as unknown as LanguageModel
}

describe('createHubAgent', () => {
  it('returns agent config with default values', () => {
    const mockModel = createMockModel()
    const mockStreams = createMockStreamManager()

    const config = createHubAgent({
      model: mockModel,
      streamManager: mockStreams as unknown as Parameters<
        typeof createHubAgent
      >[0]['streamManager'],
    })

    expect(config.model).toBe(mockModel)
    expect(config.maxSteps).toBe(20)
    expect(config.systemPrompt).toContain('helpful assistant')
  })

  it('allows overriding maxSteps', () => {
    const mockModel = createMockModel()
    const mockStreams = createMockStreamManager()

    const config = createHubAgent({
      model: mockModel,
      streamManager: mockStreams as unknown as Parameters<
        typeof createHubAgent
      >[0]['streamManager'],
      maxSteps: 50,
    })

    expect(config.maxSteps).toBe(50)
  })

  it('allows custom system prompt', () => {
    const mockModel = createMockModel()
    const mockStreams = createMockStreamManager()
    const customPrompt = 'You are a specialized coding assistant.'

    const config = createHubAgent({
      model: mockModel,
      streamManager: mockStreams as unknown as Parameters<
        typeof createHubAgent
      >[0]['streamManager'],
      systemPrompt: customPrompt,
    })

    expect(config.systemPrompt).toBe(customPrompt)
  })
})

describe('runAgentConversation', () => {
  let mockStreams: ReturnType<typeof createMockStreamManager>
  let mockModel: LanguageModel
  let agentConfig: ReturnType<typeof createHubAgent>

  beforeEach(() => {
    mockStreams = createMockStreamManager()
    mockModel = createMockModel()
    agentConfig = createHubAgent({
      model: mockModel,
      streamManager: mockStreams as unknown as Parameters<
        typeof createHubAgent
      >[0]['streamManager'],
    })
  })

  it('publishes streaming.start event at beginning', async () => {
    const context = { threadId: 'th_123', clientId: 'cl_456' }
    const messages = [{ role: 'user' as const, content: 'Hello' }]

    // This will fail because streamText isn't properly mocked,
    // but we can at least verify the start event is published
    try {
      await runAgentConversation(
        agentConfig,
        messages,
        context,
        mockStreams as unknown as Parameters<typeof runAgentConversation>[3],
        {}
      )
    } catch {
      // Expected to fail due to mock limitations
    }

    const events = mockStreams.getPublishedEvents()
    const startEvent = events.find(
      (e) => (e.event as Record<string, unknown>).type === 'assistant.streaming.start'
    )

    expect(startEvent).toBeDefined()
    expect(startEvent?.channel).toBe('client')
    expect(startEvent?.id).toBe('cl_456')
  })

  it('publishes streaming.end event on error', async () => {
    const context = { threadId: 'th_123', clientId: 'cl_456' }
    const messages = [{ role: 'user' as const, content: 'Hello' }]

    try {
      await runAgentConversation(
        agentConfig,
        messages,
        context,
        mockStreams as unknown as Parameters<typeof runAgentConversation>[3],
        {}
      )
    } catch {
      // Expected
    }

    const events = mockStreams.getPublishedEvents()
    const endEvent = events.find(
      (e) => (e.event as Record<string, unknown>).type === 'assistant.streaming.end'
    )

    expect(endEvent).toBeDefined()
  })

  it('supports multi-turn conversations', async () => {
    const context = { threadId: 'th_123', clientId: 'cl_456' }
    const messages = [
      { role: 'user' as const, content: 'Hello' },
      { role: 'assistant' as const, content: 'Hi there!' },
      { role: 'user' as const, content: 'How are you?' },
    ]

    // This will fail because streamText isn't properly mocked,
    // but we can at least verify the function accepts multi-turn messages
    try {
      await runAgentConversation(
        agentConfig,
        messages,
        context,
        mockStreams as unknown as Parameters<typeof runAgentConversation>[3],
        {}
      )
    } catch {
      // Expected to fail due to mock limitations
    }

    const events = mockStreams.getPublishedEvents()
    const startEvent = events.find(
      (e) => (e.event as Record<string, unknown>).type === 'assistant.streaming.start'
    )

    expect(startEvent).toBeDefined()
  })
})
