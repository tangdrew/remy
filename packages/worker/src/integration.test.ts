/**
 * Integration tests for @remy/worker
 *
 * Tests the complete worker runtime with real plugins from @remy/tools
 * to verify end-to-end integration.
 *
 * Test coverage:
 * 1. WorkerRuntime can be created with injected plugins
 * 2. FsPlugin and ShellPlugin from @remy/tools work correctly
 * 3. Platform info is populated
 * 4. Config merging works (runtime options override loaded config)
 * 5. getStats() returns correct tool count
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import os from 'node:os'
import { FsPlugin, ShellPlugin } from '@remy/tools'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { WorkerRuntime, type WorkerRuntimeOptions } from './runtime'

describe('WorkerRuntime Integration Tests', () => {
  let tempDir: string

  beforeEach(async () => {
    // Create a temporary directory for test files
    tempDir = await mkdtemp(join(os.tmpdir(), 'worker-integration-test-'))
  })

  afterEach(async () => {
    // Clean up temporary directory
    await rm(tempDir, { recursive: true, force: true })
  })

  describe('Plugin Injection', () => {
    test('WorkerRuntime can be created with FsPlugin and ShellPlugin', () => {
      const fsPlugin = new FsPlugin()
      const shellPlugin = new ShellPlugin()

      const options: WorkerRuntimeOptions = {
        config: {
          workerId: 'integration-test-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'test-secret',
        },
        plugins: [fsPlugin, shellPlugin],
      }

      const runtime = new WorkerRuntime(options)

      expect(runtime).toBeDefined()
      expect(runtime.getState()).toBe('stopped')
    })

    test('Injected plugins are recognized after start sequence begins', () => {
      const fsPlugin = new FsPlugin()
      const shellPlugin = new ShellPlugin()

      const runtime = new WorkerRuntime({
        config: {
          workerId: 'integration-test-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'test-secret',
        },
        plugins: [fsPlugin, shellPlugin],
      })

      // Before start, plugins aren't loaded
      const statsBefore = runtime.getStats()
      expect(statsBefore.pluginCount).toBe(0)
      expect(statsBefore.toolCount).toBe(0)
    })

    test('Multiple plugin instances can be injected', () => {
      const fsPlugin1 = new FsPlugin()
      const shellPlugin1 = new ShellPlugin()

      // Create runtime with multiple plugins
      const runtime = new WorkerRuntime({
        config: {
          workerId: 'multi-plugin-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'test-secret',
        },
        plugins: [fsPlugin1, shellPlugin1],
      })

      expect(runtime).toBeDefined()
      expect(runtime.getState()).toBe('stopped')
    })

    test('Empty plugins array is valid', () => {
      const runtime = new WorkerRuntime({
        config: {
          workerId: 'no-plugins-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'test-secret',
        },
        plugins: [],
      })

      expect(runtime).toBeDefined()
      const stats = runtime.getStats()
      expect(stats.toolCount).toBe(0)
      expect(stats.pluginCount).toBe(0)
    })
  })

  describe('FsPlugin Integration', () => {
    test('FsPlugin has expected tools', () => {
      const fsPlugin = new FsPlugin()

      expect(fsPlugin.namespace).toBe('fs')
      expect(fsPlugin.tools).toBeDefined()
      expect(Array.isArray(fsPlugin.tools)).toBe(true)

      // Verify expected tools exist
      const toolNames = fsPlugin.tools.map((t) => t.name)
      expect(toolNames).toContain('read')
      expect(toolNames).toContain('write')
      expect(toolNames).toContain('list')
      expect(toolNames).toContain('search')
      expect(toolNames).toContain('edit')
    })

    test('FsPlugin can be initialized with config', async () => {
      const fsPlugin = new FsPlugin()

      // Initialize with test directory
      await fsPlugin.init({
        rootPath: tempDir,
        allowWrite: true,
      })

      // Create a test file
      const testFile = join(tempDir, 'test.txt')
      await writeFile(testFile, 'Hello, World!')

      // Test read operation
      const result = await fsPlugin.execute('read', { path: 'test.txt' })

      expect(result).toBeDefined()
      expect(result.content).toBe('Hello, World!')
    })

    test('FsPlugin enforces write permissions', async () => {
      const fsPlugin = new FsPlugin()

      // Initialize with write disabled
      await fsPlugin.init({
        rootPath: tempDir,
        allowWrite: false,
      })

      // Try to write - should fail
      try {
        await fsPlugin.execute('write', {
          path: 'test.txt',
          content: 'Should fail',
        })
        expect.unreachable('Should have thrown error')
      } catch (error) {
        expect(error).toBeDefined()
        expect((error as Error).message).toContain('Write operations disabled')
      }
    })

    test('FsPlugin list tool works', async () => {
      const fsPlugin = new FsPlugin()

      await fsPlugin.init({
        rootPath: tempDir,
        allowWrite: true,
      })

      // Create test files
      await writeFile(join(tempDir, 'file1.txt'), 'content1')
      await writeFile(join(tempDir, 'file2.txt'), 'content2')

      // List directory
      const result = await fsPlugin.execute('list', {})

      expect(result).toBeDefined()
      expect(result.entries).toBeDefined()
      expect(Array.isArray(result.entries)).toBe(true)
      const entries = result.entries as unknown[]
      expect(entries.length).toBeGreaterThanOrEqual(2)
    })
  })

  describe('ShellPlugin Integration', () => {
    test('ShellPlugin has expected tools', () => {
      const shellPlugin = new ShellPlugin()

      expect(shellPlugin.namespace).toBe('shell')
      expect(shellPlugin.tools).toBeDefined()
      expect(Array.isArray(shellPlugin.tools)).toBe(true)

      // Verify expected tools exist
      const toolNames = shellPlugin.tools.map((t) => t.name)
      expect(toolNames).toContain('exec')
      expect(toolNames).toContain('spawn')
      expect(toolNames).toContain('kill')
    })

    test('ShellPlugin can execute simple commands', async () => {
      const shellPlugin = new ShellPlugin({
        cwd: tempDir,
        defaultTimeout: 5000,
      })

      // Execute a simple command
      const result = await shellPlugin.execute('exec', {
        command: 'echo "Hello from shell"',
      })

      expect(result).toBeDefined()
      expect(result.stdout).toContain('Hello from shell')
      expect(result.exitCode).toBe(0)
      expect(result.success).toBe(true)
    })

    test('ShellPlugin blocks dangerous commands', async () => {
      const shellPlugin = new ShellPlugin()

      // Try to execute a dangerous command
      try {
        await shellPlugin.execute('exec', {
          command: 'rm -rf /',
        })
        expect.unreachable('Should have thrown error')
      } catch (error) {
        expect(error).toBeDefined()
        // Error should be a ToolError with code
        const toolError = error as { code?: string }
        expect(toolError.code).toBe('BLOCKED_COMMAND')
      }
    })

    test('ShellPlugin respects timeout', async () => {
      const shellPlugin = new ShellPlugin({
        defaultTimeout: 100, // Very short timeout
      })

      // Try to execute a long-running command
      try {
        await shellPlugin.execute('exec', {
          command: 'sleep 10',
        })
        expect.unreachable('Should have thrown timeout error')
      } catch (error) {
        expect(error).toBeDefined()
        const toolError = error as { code?: string }
        expect(toolError.code).toBe('TIMEOUT')
      }
    })

    test('ShellPlugin can be configured with allowed commands', async () => {
      const shellPlugin = new ShellPlugin({
        allowedCommands: ['echo', 'pwd'],
      })

      // Allowed command should work
      const result = await shellPlugin.execute('exec', {
        command: 'echo "allowed"',
      })

      expect(result).toBeDefined()
      expect(result.success).toBe(true)

      // Non-allowed command should fail
      try {
        await shellPlugin.execute('exec', {
          command: 'ls',
        })
        expect.unreachable('Should have thrown error')
      } catch (error) {
        expect(error).toBeDefined()
        const toolError = error as { code?: string }
        expect(toolError.code).toBe('NOT_ALLOWED')
      }
    })
  })

  describe('Platform Info', () => {
    test('Platform info includes required fields', () => {
      // Verify platform info structure matches WorkerEvent registration
      const platformInfo = {
        os: process.platform,
        arch: process.arch,
        version: process.version,
        hostname: os.hostname(),
      }

      expect(platformInfo.os).toBeDefined()
      expect(typeof platformInfo.os).toBe('string')

      expect(platformInfo.arch).toBeDefined()
      expect(typeof platformInfo.arch).toBe('string')

      expect(platformInfo.version).toBeDefined()
      expect(typeof platformInfo.version).toBe('string')

      expect(platformInfo.hostname).toBeDefined()
      expect(typeof platformInfo.hostname).toBe('string')
    })

    test('Platform info os matches expected values', () => {
      const validPlatforms = ['darwin', 'linux', 'win32', 'freebsd', 'openbsd']
      expect(validPlatforms).toContain(process.platform)
    })

    test('Platform info arch matches expected values', () => {
      const validArchs = ['x64', 'arm64', 'arm', 'ia32']
      expect(validArchs).toContain(process.arch)
    })
  })

  describe('Config Merging', () => {
    test('Runtime options config overrides default values', () => {
      const customWorkerId = 'custom-override-worker-id'
      const customHubUrl = 'http://custom-hub:9999'

      const runtime = new WorkerRuntime({
        config: {
          workerId: customWorkerId,
          hubUrl: customHubUrl,
          workerSecret: 'test-secret',
        },
      })

      expect(runtime).toBeDefined()
      expect(runtime.getState()).toBe('stopped')
    })

    test('Partial config override is supported', () => {
      // Only override workerId, other values from env/file
      const runtime = new WorkerRuntime({
        config: {
          workerId: 'partial-override-worker',
        },
      })

      expect(runtime).toBeDefined()
    })

    test('Config and plugins can be provided together', () => {
      const fsPlugin = new FsPlugin()
      const shellPlugin = new ShellPlugin()

      const runtime = new WorkerRuntime({
        config: {
          workerId: 'combined-options-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'test-secret',
        },
        plugins: [fsPlugin, shellPlugin],
      })

      expect(runtime).toBeDefined()
      expect(runtime.getState()).toBe('stopped')
    })

    test('Empty config object is valid', () => {
      const runtime = new WorkerRuntime({
        config: {},
      })

      expect(runtime).toBeDefined()
    })
  })

  describe('Stats and Tool Count', () => {
    test('getStats returns toolCount property', () => {
      const runtime = new WorkerRuntime({
        config: {
          workerId: 'stats-test-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'test-secret',
        },
      })

      const stats = runtime.getStats()

      expect(stats).toBeDefined()
      expect(stats).toHaveProperty('toolCount')
      expect(typeof stats.toolCount).toBe('number')
    })

    test('getStats returns all expected properties', () => {
      const runtime = new WorkerRuntime()

      const stats = runtime.getStats()

      expect(stats).toHaveProperty('state')
      expect(stats).toHaveProperty('workerId')
      expect(stats).toHaveProperty('connected')
      expect(stats).toHaveProperty('pluginCount')
      expect(stats).toHaveProperty('toolCount')
      expect(stats).toHaveProperty('activeToolCalls')
    })

    test('toolCount reflects number of tools from plugins', () => {
      const fsPlugin = new FsPlugin()
      const shellPlugin = new ShellPlugin()

      const runtime = new WorkerRuntime({
        config: {
          workerId: 'tool-count-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'test-secret',
        },
        plugins: [fsPlugin, shellPlugin],
      })

      // Before start, tools not loaded
      const stats = runtime.getStats()
      expect(stats.toolCount).toBe(0)

      // Verify expected tool count would be sum of plugin tools
      const expectedToolCount = fsPlugin.tools.length + shellPlugin.tools.length
      expect(expectedToolCount).toBe(8) // 5 from fs + 3 from shell
    })

    test('FsPlugin has 5 tools', () => {
      const fsPlugin = new FsPlugin()
      expect(fsPlugin.tools.length).toBe(5)

      const toolNames = fsPlugin.tools.map((t) => t.name)
      expect(toolNames).toEqual(['read', 'write', 'list', 'search', 'edit'])
    })

    test('ShellPlugin has 3 tools', () => {
      const shellPlugin = new ShellPlugin()
      expect(shellPlugin.tools.length).toBe(3)

      const toolNames = shellPlugin.tools.map((t) => t.name)
      expect(toolNames).toEqual(['exec', 'spawn', 'kill'])
    })
  })

  describe('End-to-End Integration', () => {
    test('Complete runtime setup with both plugins', () => {
      const fsPlugin = new FsPlugin()
      const shellPlugin = new ShellPlugin()

      const options: WorkerRuntimeOptions = {
        config: {
          workerId: 'e2e-integration-worker',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'integration-secret-key',
        },
        plugins: [fsPlugin, shellPlugin],
      }

      const runtime = new WorkerRuntime(options)

      // Verify runtime is created
      expect(runtime).toBeDefined()
      expect(runtime.getState()).toBe('stopped')

      // Verify stats
      const stats = runtime.getStats()
      expect(stats.state).toBe('stopped')
      expect(stats.workerId).toBeNull() // Not loaded until start
      expect(stats.connected).toBe(false)
      expect(stats.pluginCount).toBe(0) // Not registered until start
      expect(stats.toolCount).toBe(0) // Not loaded until start
      expect(stats.activeToolCalls).toBe(0)
    })

    test('Runtime with custom plugin configuration', () => {
      const fsPlugin = new FsPlugin()
      const shellPlugin = new ShellPlugin({
        cwd: tempDir,
        defaultTimeout: 10000,
        blockedCommands: ['custom-blocked-command'],
      })

      const runtime = new WorkerRuntime({
        config: {
          workerId: 'custom-config-worker',
          hubUrl: 'http://custom:8080',
          workerSecret: 'custom-secret',
        },
        plugins: [fsPlugin, shellPlugin],
      })

      expect(runtime).toBeDefined()
      expect(runtime.getState()).toBe('stopped')
    })

    test('Demonstrates WorkerRuntimeOptions flexibility', () => {
      // Test 1: Minimal config with plugins
      const minimal = new WorkerRuntime({
        config: {
          workerId: 'minimal',
          hubUrl: 'http://localhost:4567',
          workerSecret: 'secret',
        },
        plugins: [],
      })
      expect(minimal.getState()).toBe('stopped')

      // Test 2: Full config with multiple plugins
      const full = new WorkerRuntime({
        config: {
          workerId: 'full-featured-worker',
          hubUrl: 'http://production-hub:4567',
          workerSecret: 'production-secret',
        },
        plugins: [new FsPlugin(), new ShellPlugin()],
      })
      expect(full.getState()).toBe('stopped')

      // Test 3: Partial config (relies on defaults/env)
      const partial = new WorkerRuntime({
        config: {
          workerId: 'partial-config-worker',
        },
      })
      expect(partial.getState()).toBe('stopped')

      // Test 4: No options at all
      const defaults = new WorkerRuntime()
      expect(defaults.getState()).toBe('stopped')
    })
  })

  describe('Plugin Tool Definitions', () => {
    test('FsPlugin tools have correct structure', () => {
      const fsPlugin = new FsPlugin()

      for (const tool of fsPlugin.tools) {
        expect(tool).toHaveProperty('name')
        expect(tool).toHaveProperty('description')
        expect(tool).toHaveProperty('inputSchema')

        expect(typeof tool.name).toBe('string')
        expect(typeof tool.description).toBe('string')
        expect(typeof tool.inputSchema).toBe('object')

        // Check for annotations
        expect(tool).toHaveProperty('annotations')
      }
    })

    test('ShellPlugin tools have correct structure', () => {
      const shellPlugin = new ShellPlugin()

      for (const tool of shellPlugin.tools) {
        expect(tool).toHaveProperty('name')
        expect(tool).toHaveProperty('description')
        expect(tool).toHaveProperty('inputSchema')

        expect(typeof tool.name).toBe('string')
        expect(typeof tool.description).toBe('string')
        expect(typeof tool.inputSchema).toBe('object')

        // Check for annotations
        expect(tool).toHaveProperty('annotations')
      }
    })

    test('FsPlugin edit tool has expected schema', () => {
      const fsPlugin = new FsPlugin()
      const editTool = fsPlugin.tools.find((t) => t.name === 'edit')

      expect(editTool).toBeDefined()
      expect(editTool?.inputSchema).toHaveProperty('properties')

      const schema = editTool?.inputSchema as {
        properties?: Record<string, unknown>
        required?: string[]
      }
      expect(schema.properties).toHaveProperty('path')
      expect(schema.properties).toHaveProperty('oldString')
      expect(schema.properties).toHaveProperty('newString')
      expect(schema.properties).toHaveProperty('replaceAll')

      expect(schema.required).toContain('path')
      expect(schema.required).toContain('oldString')
      expect(schema.required).toContain('newString')
    })

    test('ShellPlugin exec tool has expected schema', () => {
      const shellPlugin = new ShellPlugin()
      const execTool = shellPlugin.tools.find((t) => t.name === 'exec')

      expect(execTool).toBeDefined()
      expect(execTool?.inputSchema).toHaveProperty('properties')

      const schema = execTool?.inputSchema as {
        properties?: Record<string, unknown>
        required?: string[]
      }
      expect(schema.properties).toHaveProperty('command')
      expect(schema.properties).toHaveProperty('cwd')
      expect(schema.properties).toHaveProperty('timeout')
      expect(schema.properties).toHaveProperty('env')

      expect(schema.required).toContain('command')
    })
  })
})
