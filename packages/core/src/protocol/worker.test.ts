/**
 * Worker Protocol type tests
 *
 * Tests validate that:
 * 1. WorkerRegisterEvent accepts platform info (os, arch, version, hostname)
 * 2. WorkerRegisterEvent accepts optional worker name
 * 3. Type inference works correctly
 */

import { describe, expect, test } from 'bun:test'
import type { WorkerRegisterEvent } from './worker'
import { isWorkerRegisterEvent } from './worker'

describe('WorkerRegisterEvent', () => {
  test('accepts complete platform info with all fields', () => {
    const event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'worker-123',
      name: 'my-worker',
      tools: [],
      capabilities: [],
      platform: {
        os: 'darwin',
        arch: 'arm64',
        version: 'v1.0.0',
        hostname: 'macbook-pro.local',
      },
    }

    expect(isWorkerRegisterEvent(event)).toBe(true)
    expect(event.platform?.os).toBe('darwin')
    expect(event.platform?.arch).toBe('arm64')
    expect(event.platform?.version).toBe('v1.0.0')
    expect(event.platform?.hostname).toBe('macbook-pro.local')
    expect(event.name).toBe('my-worker')
  })

  test('accepts partial platform info', () => {
    const event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'worker-456',
      tools: [],
      capabilities: [],
      platform: {
        os: 'linux',
        arch: 'x64',
      },
    }

    expect(isWorkerRegisterEvent(event)).toBe(true)
    expect(event.platform?.os).toBe('linux')
    expect(event.platform?.arch).toBe('x64')
    expect(event.platform?.version).toBeUndefined()
    expect(event.platform?.hostname).toBeUndefined()
  })

  test('accepts event without platform info', () => {
    const event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'worker-789',
      tools: [],
      capabilities: [],
    }

    expect(isWorkerRegisterEvent(event)).toBe(true)
    expect(event.platform).toBeUndefined()
  })

  test('accepts event without worker name', () => {
    const event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'worker-000',
      tools: [],
      capabilities: [],
    }

    expect(isWorkerRegisterEvent(event)).toBe(true)
    expect(event.name).toBeUndefined()
  })

  test('accepts event with worker name', () => {
    const event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'worker-001',
      name: 'production-worker-1',
      tools: [],
      capabilities: [],
    }

    expect(isWorkerRegisterEvent(event)).toBe(true)
    expect(event.name).toBe('production-worker-1')
  })

  test('platform supports different OS values', () => {
    const darwinEvent: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'w1',
      tools: [],
      capabilities: [],
      platform: { os: 'darwin' },
    }

    const linuxEvent: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'w2',
      tools: [],
      capabilities: [],
      platform: { os: 'linux' },
    }

    const win32Event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'w3',
      tools: [],
      capabilities: [],
      platform: { os: 'win32' },
    }

    expect(darwinEvent.platform?.os).toBe('darwin')
    expect(linuxEvent.platform?.os).toBe('linux')
    expect(win32Event.platform?.os).toBe('win32')
  })

  test('platform supports different arch values', () => {
    const x64Event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'w1',
      tools: [],
      capabilities: [],
      platform: { arch: 'x64' },
    }

    const arm64Event: WorkerRegisterEvent = {
      type: 'register',
      workerId: 'w2',
      tools: [],
      capabilities: [],
      platform: { arch: 'arm64' },
    }

    expect(x64Event.platform?.arch).toBe('x64')
    expect(arm64Event.platform?.arch).toBe('arm64')
  })
})
