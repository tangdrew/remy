/**
 * Tests for Worker Tools Converter
 *
 * Tests JSON Schema to Zod conversion and tool creation.
 */

import { describe, expect, it, mock } from 'bun:test'
import { createWorkerTools } from './worker-tools'

// Mock the registry module
mock.module('../registry/workers.js', () => ({
  getOnlineWorkers: async () => [
    {
      id: 'worker-1',
      tools: [
        {
          name: 'read_file',
          description: 'Read a file from disk',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'File path to read' },
              encoding: { type: 'string', description: 'File encoding' },
            },
            required: ['path'],
          },
          annotations: {
            destructiveHint: false,
          },
        },
        {
          name: 'write_file',
          description: 'Write content to a file',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'File path to write' },
              content: { type: 'string', description: 'Content to write' },
            },
            required: ['path', 'content'],
          },
          annotations: {
            destructiveHint: true,
          },
        },
      ],
    },
    {
      id: 'worker-2',
      tools: [
        {
          name: 'shell_exec',
          description: 'Execute a shell command',
          inputSchema: {
            type: 'object',
            properties: {
              command: { type: 'string' },
              cwd: { type: 'string' },
              timeout: { type: 'number' },
            },
            required: ['command'],
          },
          annotations: {
            destructiveHint: true,
          },
        },
      ],
    },
  ],
}))

// Mock the executor module
mock.module('../mcp/executor.js', () => ({
  executeOnWorker: async (
    _streamManager: unknown,
    workerId: string,
    toolName: string,
    args: unknown
  ) => {
    return {
      result: { success: true, workerId, toolName, args },
    }
  },
}))

// Mock store
const mockStore = {
  query: async () => [],
  commit: async () => {},
}

// Mock stream manager
const mockStreamManager = {
  publish: () => {},
}

describe('createWorkerTools', () => {
  it('creates tools from all workers', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    expect(Object.keys(tools)).toHaveLength(3)
    expect(tools['worker-1:read_file']).toBeDefined()
    expect(tools['worker-1:write_file']).toBeDefined()
    expect(tools['worker-2:shell_exec']).toBeDefined()
  })

  it('creates namespaced tool names', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    // All tool names should be prefixed with worker ID
    for (const toolName of Object.keys(tools)) {
      expect(toolName).toMatch(/^worker-\d+:.+$/)
    }
  })

  it('preserves tool descriptions', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    const readFileTool = tools['worker-1:read_file']
    expect(readFileTool.description).toBe('Read a file from disk')
  })

  it('sets needsApproval based on destructiveHint', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    // read_file is not destructive
    const readFileTool = tools['worker-1:read_file']
    expect(readFileTool.needsApproval).toBeFalsy()

    // write_file is destructive
    const writeFileTool = tools['worker-1:write_file']
    expect(writeFileTool.needsApproval).toBe(true)

    // shell_exec is destructive
    const shellExecTool = tools['worker-2:shell_exec']
    expect(shellExecTool.needsApproval).toBe(true)
  })

  it('tool execute function routes to worker', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    const readFileTool = tools['worker-1:read_file']
    const result = await readFileTool.execute({ path: '/test/file.txt' }, {} as never)

    expect(result).toEqual({
      success: true,
      workerId: 'worker-1',
      toolName: 'read_file',
      args: { path: '/test/file.txt' },
    })
  })
})

describe('JSON Schema to Zod conversion', () => {
  it('creates executable tools with proper structure', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    const tool = tools['worker-1:read_file']
    // AI SDK tools have execute function and description
    expect(tool.execute).toBeDefined()
    expect(typeof tool.execute).toBe('function')
    expect(tool.description).toBe('Read a file from disk')
  })

  it('tools can be executed with arguments', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    const tool = tools['worker-1:read_file']
    // Execute should work with valid args
    const result = await tool.execute({ path: '/test.txt', encoding: 'utf-8' }, {} as never)
    expect(result).toBeDefined()
  })

  it('tools work with number properties', async () => {
    const tools = await createWorkerTools(
      mockStore as Parameters<typeof createWorkerTools>[0],
      mockStreamManager as Parameters<typeof createWorkerTools>[1]
    )

    const tool = tools['worker-2:shell_exec']
    // Execute with timeout (number property)
    const result = await tool.execute({ command: 'echo test', timeout: 5000 }, {} as never)
    expect(result).toBeDefined()
  })
})
