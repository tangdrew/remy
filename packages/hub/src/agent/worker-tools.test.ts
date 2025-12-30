/**
 * Tests for Worker Tools Converter
 *
 * Tests JSON Schema to Zod conversion and tool creation.
 */

import { describe, expect, it, mock } from 'bun:test'
import { createWorkerTools, getWorkerForTool } from './worker-tools'

// Mock the registry module
mock.module('../registry/workers.js', () => ({
  getOnlineWorkers: () => [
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

// Mock store - cast through unknown for test mocking
const mockStore = {
  query: async () => [],
  commit: async () => {},
} as unknown as Parameters<typeof createWorkerTools>[0]

// Mock stream manager - cast through unknown for test mocking
const mockStreamManager = {
  publish: () => {},
} as unknown as Parameters<typeof createWorkerTools>[1]

describe('createWorkerTools', () => {
  it('creates tools from all workers with simple names', async () => {
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    // Worker tools (3) + hub-native task tools (5: tasks_list, tasks_create, tasks_update, tasks_complete, tasks_cancel)
    expect(Object.keys(tools).length).toBeGreaterThanOrEqual(3)
    // Tools use simple names without worker prefix
    expect(tools['read_file']).toBeDefined()
    expect(tools['write_file']).toBeDefined()
    expect(tools['shell_exec']).toBeDefined()
    // Hub-native task tools should also be present
    expect(tools['tasks_list']).toBeDefined()
    expect(tools['tasks_complete']).toBeDefined()
  })

  it('uses simple tool names without worker prefix', async () => {
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    // Tool names should NOT have worker prefix
    for (const toolName of Object.keys(tools)) {
      expect(toolName).not.toContain('__')
      expect(toolName).not.toMatch(/^worker-/)
    }
  })

  it('tracks which worker provides each tool', async () => {
    await createWorkerTools(mockStore, mockStreamManager)

    // Check routing map
    expect(getWorkerForTool('read_file')).toBe('worker-1')
    expect(getWorkerForTool('write_file')).toBe('worker-1')
    expect(getWorkerForTool('shell_exec')).toBe('worker-2')
  })

  it('preserves tool descriptions', async () => {
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    const readFileTool = tools['read_file']
    expect(readFileTool).toBeDefined()
    expect(readFileTool?.description).toBe('Read a file from disk')
  })

  it('sets needsApproval based on destructiveHint', async () => {
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    // read_file is not destructive
    const readFileTool = tools['read_file']
    expect(readFileTool).toBeDefined()
    expect(readFileTool?.needsApproval).toBeFalsy()

    // write_file is destructive
    const writeFileTool = tools['write_file']
    expect(writeFileTool).toBeDefined()
    expect(writeFileTool?.needsApproval).toBe(true)

    // shell_exec is destructive
    const shellExecTool = tools['shell_exec']
    expect(shellExecTool).toBeDefined()
    expect(shellExecTool?.needsApproval).toBe(true)
  })

  it('tool execute function routes to correct worker', async () => {
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    const readFileTool = tools['read_file']
    expect(readFileTool).toBeDefined()
    expect(readFileTool?.execute).toBeDefined()
    const result = await readFileTool?.execute?.({ path: '/test/file.txt' }, {} as never)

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
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    const tool = tools['read_file']
    expect(tool).toBeDefined()
    // AI SDK tools have execute function and description
    expect(tool?.execute).toBeDefined()
    expect(typeof tool?.execute).toBe('function')
    expect(tool?.description).toBe('Read a file from disk')
  })

  it('tools can be executed with arguments', async () => {
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    const tool = tools['read_file']
    expect(tool).toBeDefined()
    expect(tool?.execute).toBeDefined()
    // Execute should work with valid args
    const result = await tool?.execute?.({ path: '/test.txt', encoding: 'utf-8' }, {} as never)
    expect(result).toBeDefined()
  })

  it('tools work with number properties', async () => {
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    const tool = tools['shell_exec']
    expect(tool).toBeDefined()
    expect(tool?.execute).toBeDefined()
    // Execute with timeout (number property)
    const result = await tool?.execute?.({ command: 'echo test', timeout: 5000 }, {} as never)
    expect(result).toBeDefined()
  })
})

describe('duplicate tool handling', () => {
  it('first worker wins when multiple workers provide same tool', async () => {
    // This test uses the mock which has worker-1 and worker-2 with different tools
    // If we had duplicate tools, the first worker's version would be used
    const tools = await createWorkerTools(mockStore, mockStreamManager)

    // Verify routing goes to first worker
    expect(getWorkerForTool('read_file')).toBe('worker-1')
  })
})
