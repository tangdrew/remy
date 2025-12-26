/**
 * Tests for Durable Streams server integration.
 *
 * Uses TDD approach to verify server functionality.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DurableStream } from '@durable-streams/client'
import { type StreamServer, startStreamServer } from './server'

describe('Durable Streams Server', () => {
  let server: StreamServer
  let testDir: string

  beforeAll(async () => {
    // Create a temporary directory for test data
    testDir = mkdtempSync(join(tmpdir(), 'durable-streams-test-'))

    // Start the server
    server = await startStreamServer({
      port: 0, // Use random available port
      dataDir: testDir,
    })
  })

  afterAll(async () => {
    // Stop the server
    await server.stop()

    // Clean up test directory
    rmSync(testDir, { recursive: true, force: true })
  })

  test('server can be started', () => {
    expect(server).toBeDefined()
    expect(server.baseUrl).toBeDefined()
    expect(server.port).toBeGreaterThan(0)
  })

  test('server listens on configured port', () => {
    expect(server.port).toBeGreaterThan(0)
    expect(server.baseUrl).toContain(`${server.port}`)
  })

  test('server can create and append to streams', async () => {
    const streamUrl = `${server.baseUrl}/v1/stream/test-stream`

    // Create a stream
    const handle = await DurableStream.create({
      url: streamUrl,
      contentType: 'application/json',
    })

    expect(handle).toBeDefined()

    // Append data
    await handle.append({ message: 'Hello, Durable Streams!' })

    // Read back the data
    const response = await handle.stream({ live: false })
    const data = await response.json()

    expect(data).toHaveLength(1)
    expect(data[0]).toEqual({ message: 'Hello, Durable Streams!' })
  })

  test('server supports offset-based resumption', async () => {
    const streamUrl = `${server.baseUrl}/v1/stream/resume-test`

    // Create a stream and append initial data
    const handle = await DurableStream.create({
      url: streamUrl,
      contentType: 'application/json',
    })

    await handle.append({ seq: 1 })
    await handle.append({ seq: 2 })

    // Read initial data
    const first = await handle.stream({ live: false })
    const firstData = await first.json()
    expect(firstData).toHaveLength(2)

    // Save the offset
    const offset = first.offset

    // Append more data
    await handle.append({ seq: 3 })

    // Resume from offset - should only get new data
    const resumed = await handle.stream({ offset, live: false })
    const resumedData = await resumed.json()

    expect(resumedData).toHaveLength(1)
    expect(resumedData[0]).toEqual({ seq: 3 })
  })

  test('server supports multiple streams', async () => {
    const stream1Url = `${server.baseUrl}/v1/stream/multi-test-1`
    const stream2Url = `${server.baseUrl}/v1/stream/multi-test-2`

    // Create two streams
    const handle1 = await DurableStream.create({
      url: stream1Url,
      contentType: 'text/plain',
    })

    const handle2 = await DurableStream.create({
      url: stream2Url,
      contentType: 'text/plain',
    })

    // Append different data to each
    await handle1.append('Stream 1 data')
    await handle2.append('Stream 2 data')

    // Read back and verify isolation
    const res1 = await handle1.stream({ live: false })
    const data1 = await res1.text()
    expect(data1).toBe('Stream 1 data')

    const res2 = await handle2.stream({ live: false })
    const data2 = await res2.text()
    expect(data2).toBe('Stream 2 data')
  })

  test('server returns valid baseUrl', () => {
    expect(server.baseUrl).toMatch(/^http:\/\//)
    expect(server.baseUrl).toContain('127.0.0.1')
    expect(server.baseUrl).toContain(server.port.toString())
  })
})
