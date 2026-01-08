/**
 * HubConnection tests
 *
 * Tests validate that:
 * 1. Connection state management (connect/disconnect)
 * 2. Event routing to correct endpoints
 * 3. Authentication headers are included
 * 4. Error handling for disconnected state
 */

import { describe, expect, test, beforeEach, afterEach, mock } from 'bun:test'
import type { WorkerEvent } from '@remy/core/protocol'
import { HubConnection } from './connection'

// Mock fetch globally
const originalFetch = globalThis.fetch
let mockFetch: ReturnType<typeof mock>

beforeEach(() => {
  mockFetch = mock(() => Promise.resolve(new Response('{}', { status: 200 })))
  globalThis.fetch = mockFetch as any
})

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('HubConnection', () => {
  const mockOptions = {
    hubUrl: 'http://localhost:4567',
    workerId: 'test-worker-123',
    workerSecret: 'test-secret-456',
    onCommand: mock(() => {}),
    onError: mock(() => {}),
  }

  describe('connect()', () => {
    test('sets isConnected to true', async () => {
      const connection = new HubConnection(mockOptions)

      expect(connection.isConnected).toBe(false)

      await connection.connect()

      expect(connection.isConnected).toBe(true)

      await connection.disconnect()
    })

    test('throws if already connected', async () => {
      const connection = new HubConnection(mockOptions)

      await connection.connect()

      await expect(connection.connect()).rejects.toThrow('Already connected')

      await connection.disconnect()
    })
  })

  describe('disconnect()', () => {
    test('sets isConnected to false', async () => {
      const connection = new HubConnection(mockOptions)

      await connection.connect()
      expect(connection.isConnected).toBe(true)

      await connection.disconnect()

      expect(connection.isConnected).toBe(false)
    })

    test('can be called when already disconnected', async () => {
      const connection = new HubConnection(mockOptions)

      expect(connection.isConnected).toBe(false)

      await connection.disconnect()

      expect(connection.isConnected).toBe(false)
    })
  })

  describe('send()', () => {
    test('throws if disconnected', async () => {
      const connection = new HubConnection(mockOptions)

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await expect(connection.send(event)).rejects.toThrow('Cannot send events when disconnected')
    })

    test('routes register events to /api/workers/register', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'register',
        workerId: 'test-worker-123',
        tools: [],
        capabilities: ['test'],
      }

      await connection.send(event)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      expect(call[0]).toBe('http://localhost:4567/api/workers/register')
      expect(call[1]?.method).toBe('POST')

      await connection.disconnect()
    })

    test('routes heartbeat events to /api/workers/:id/heartbeat', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await connection.send(event)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      expect(call[0]).toBe('http://localhost:4567/api/workers/test-worker-123/heartbeat')
      expect(call[1]?.method).toBe('POST')

      await connection.disconnect()
    })

    test('routes tool.result to /api/workers/:id/submit-result', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'tool.result',
        callId: 'call-123',
        result: { success: true },
      }

      await connection.send(event)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      expect(call[0]).toBe('http://localhost:4567/api/workers/test-worker-123/submit-result')
      expect(call[1]?.method).toBe('POST')

      await connection.disconnect()
    })

    test('includes Authorization header', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await connection.send(event)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      const headers = call[1]?.headers as Record<string, string>
      expect(headers.Authorization).toBe('Bearer worker:test-worker-123:test-secret-456')

      await connection.disconnect()
    })

    test('includes Content-Type header', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'register',
        workerId: 'test-worker-123',
        tools: [],
        capabilities: [],
      }

      await connection.send(event)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      const headers = call[1]?.headers as Record<string, string>
      expect(headers['Content-Type']).toBe('application/json')

      await connection.disconnect()
    })

    test('sends event as JSON body', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'tool.result',
        callId: 'call-456',
        result: { data: 'test-data' },
      }

      await connection.send(event)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      const body = call[1]?.body as string
      expect(JSON.parse(body)).toEqual(event)

      await connection.disconnect()
    })

    test('throws on non-ok response', async () => {
      mockFetch = mock(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: { message: 'Server error' } }), { status: 500 })
        )
      )
      globalThis.fetch = mockFetch as any

      const connection = new HubConnection(mockOptions)
      await connection.connect()

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await expect(connection.send(event)).rejects.toThrow('Failed to send event: Server error')

      await connection.disconnect()
    })

    test('includes extra headers when provided', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'tool.result',
        callId: 'call-789',
        result: {},
      }

      const extraHeaders = {
        'X-Trace-Id': 'trace-123',
        'X-Span-Id': 'span-456',
      }

      await connection.send(event, extraHeaders)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      const headers = call[1]?.headers as Record<string, string>
      expect(headers['X-Trace-Id']).toBe('trace-123')
      expect(headers['X-Span-Id']).toBe('span-456')

      await connection.disconnect()
    })
  })

  describe('hubUrl handling', () => {
    test('removes trailing slash from hubUrl', async () => {
      const connection = new HubConnection({
        ...mockOptions,
        hubUrl: 'http://localhost:4567/',
      })
      await connection.connect()

      // Clear mock calls from background polling/heartbeat
      mockFetch.mockClear()

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await connection.send(event)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const call = mockFetch.mock.calls[0]
      // Should not have double slash
      expect(call[0]).toBe('http://localhost:4567/api/workers/test-worker-123/heartbeat')

      await connection.disconnect()
    })
  })

  describe('error handling', () => {
    test('handles unknown event types', async () => {
      const connection = new HubConnection(mockOptions)
      await connection.connect()

      const event = {
        type: 'unknown',
      } as any

      await expect(connection.send(event)).rejects.toThrow('Unknown event type: unknown')

      await connection.disconnect()
    })

    test('parses error response with error.message', async () => {
      mockFetch = mock(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: { message: 'Detailed error message' } }), {
            status: 400,
          })
        )
      )
      globalThis.fetch = mockFetch as any

      const connection = new HubConnection(mockOptions)
      await connection.connect()

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await expect(connection.send(event)).rejects.toThrow(
        'Failed to send event: Detailed error message'
      )

      await connection.disconnect()
    })

    test('parses error response with message field', async () => {
      mockFetch = mock(() =>
        Promise.resolve(
          new Response(JSON.stringify({ message: 'Simple error message' }), { status: 400 })
        )
      )
      globalThis.fetch = mockFetch as any

      const connection = new HubConnection(mockOptions)
      await connection.connect()

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await expect(connection.send(event)).rejects.toThrow(
        'Failed to send event: Simple error message'
      )

      await connection.disconnect()
    })

    test('falls back to statusText when no JSON error', async () => {
      mockFetch = mock(() =>
        Promise.resolve(new Response('Not Found', { status: 404, statusText: 'Not Found' }))
      )
      globalThis.fetch = mockFetch as any

      const connection = new HubConnection(mockOptions)
      await connection.connect()

      const event: WorkerEvent = {
        type: 'heartbeat',
        timestamp: new Date().toISOString(),
      }

      await expect(connection.send(event)).rejects.toThrow('Failed to send event: Not Found')

      await connection.disconnect()
    })
  })
})
