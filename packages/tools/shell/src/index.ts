/**
 * @remy/tool-shell - Shell execution plugin
 *
 * Provides secure shell command execution with configurable security controls.
 */

import type { ToolPlugin, ToolDefinition, ToolResult, ToolError } from '@remy/core'

export interface ShellConfig {
  /** Commands explicitly allowed (whitelist). If set, only these commands can run. */
  allowedCommands?: string[]

  /** Commands explicitly blocked (blacklist). Checked first. */
  blockedCommands?: string[]

  /** Default timeout in milliseconds */
  defaultTimeout?: number

  /** Default working directory for commands */
  cwd?: string

  /** Maximum number of concurrent processes */
  maxConcurrentProcesses?: number
}

interface ProcessInfo {
  pid: number
  command: string
  startedAt: Date
  subprocess: ReturnType<typeof Bun.spawn>
}

/**
 * Default blocked commands for security
 */
const DEFAULT_BLOCKED_COMMANDS = [
  'rm -rf /',
  'rm -rf /*',
  'sudo rm',
  'mkfs',
  'dd if=/dev/zero',
  ':(){ :|:& };:', // fork bomb
  'chmod -R 777 /',
  'chown -R',
  '> /dev/sda',
  'mv /* /dev/null',
]

/**
 * Extract base command from command string
 */
function extractBaseCommand(command: string): string {
  const trimmed = command.trim()
  const parts = trimmed.split(/\s+/)
  return parts[0] || ''
}

/**
 * Check if command contains dangerous patterns
 */
function isDangerousCommand(command: string, blockedCommands: string[]): boolean {
  const trimmed = command.trim().toLowerCase()

  // Check exact matches and partial matches
  for (const blocked of blockedCommands) {
    const blockedLower = blocked.toLowerCase()
    if (trimmed === blockedLower || trimmed.startsWith(blockedLower + ' ')) {
      return true
    }
  }

  // Additional pattern checks
  if (
    trimmed.includes('rm -rf /') ||
    (trimmed.includes('sudo') && trimmed.includes('rm')) ||
    trimmed.match(/>\s*\/dev\/sd[a-z]/)
  ) {
    return true
  }

  return false
}

export class ShellPlugin implements ToolPlugin {
  namespace = 'shell'

  private config: Required<ShellConfig>
  private activeProcesses: Map<number, ProcessInfo> = new Map()
  private nextPid = 1

  tools: ToolDefinition[] = [
    {
      name: 'exec',
      description:
        'Execute a shell command and wait for completion. Returns stdout, stderr, and exit code.',
      inputSchema: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'The shell command to execute',
          },
          cwd: {
            type: 'string',
            description: 'Working directory for the command (optional)',
          },
          timeout: {
            type: 'number',
            description: 'Timeout in milliseconds (optional)',
          },
          env: {
            type: 'object',
            description: 'Environment variables to set (optional)',
          },
        },
        required: ['command'],
      },
      annotations: {
        destructiveHint: true,
        approvalTimeoutMs: 30000,
      },
    },
    {
      name: 'spawn',
      description: 'Spawn a background process. Returns a process ID for tracking.',
      inputSchema: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'The shell command to execute',
          },
          cwd: {
            type: 'string',
            description: 'Working directory for the command (optional)',
          },
          env: {
            type: 'object',
            description: 'Environment variables to set (optional)',
          },
        },
        required: ['command'],
      },
      annotations: {
        destructiveHint: true,
        approvalTimeoutMs: 30000,
      },
    },
    {
      name: 'kill',
      description: 'Kill a background process by ID',
      inputSchema: {
        type: 'object',
        properties: {
          pid: {
            type: 'number',
            description: 'Process ID returned from shell.spawn',
          },
          signal: {
            type: 'string',
            description: 'Signal to send (default: SIGTERM)',
            enum: ['SIGTERM', 'SIGKILL', 'SIGINT'],
          },
        },
        required: ['pid'],
      },
      annotations: {
        destructiveHint: true,
      },
    },
  ]

  constructor(config: ShellConfig = {}) {
    this.config = {
      allowedCommands: config.allowedCommands || [],
      blockedCommands: [...DEFAULT_BLOCKED_COMMANDS, ...(config.blockedCommands || [])],
      defaultTimeout: config.defaultTimeout || 30000,
      cwd: config.cwd || process.cwd(),
      maxConcurrentProcesses: config.maxConcurrentProcesses || 10,
    }
  }

  async init(config: unknown): Promise<void> {
    // Merge runtime config if provided
    if (config && typeof config === 'object') {
      const shellConfig = config as Partial<ShellConfig>
      if (shellConfig.allowedCommands) {
        this.config.allowedCommands = shellConfig.allowedCommands
      }
      if (shellConfig.blockedCommands) {
        this.config.blockedCommands = [...DEFAULT_BLOCKED_COMMANDS, ...shellConfig.blockedCommands]
      }
      if (shellConfig.defaultTimeout) {
        this.config.defaultTimeout = shellConfig.defaultTimeout
      }
      if (shellConfig.cwd) {
        this.config.cwd = shellConfig.cwd
      }
      if (shellConfig.maxConcurrentProcesses) {
        this.config.maxConcurrentProcesses = shellConfig.maxConcurrentProcesses
      }
    }
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    switch (toolName) {
      case 'exec':
        return this.execCommand(args)
      case 'spawn':
        return this.spawnCommand(args)
      case 'kill':
        return this.killProcess(args)
      default:
        throw this.createError(`Unknown tool: ${toolName}`, 'UNKNOWN_TOOL')
    }
  }

  async destroy(): Promise<void> {
    // Kill all active processes
    for (const [pid, info] of this.activeProcesses) {
      try {
        info.subprocess.kill()
      } catch (err) {
        console.warn(`Failed to kill process ${pid}:`, err)
      }
    }
    this.activeProcesses.clear()
  }

  private validateCommand(command: string): void {
    // Check blocked list first
    if (isDangerousCommand(command, this.config.blockedCommands)) {
      throw this.createError(`Command blocked for security: ${command}`, 'BLOCKED_COMMAND')
    }

    // Check allowed list if configured
    if (this.config.allowedCommands.length > 0) {
      const baseCommand = extractBaseCommand(command)
      if (!this.config.allowedCommands.includes(baseCommand)) {
        throw this.createError(`Command not in allowed list: ${baseCommand}`, 'NOT_ALLOWED')
      }
    }
  }

  private async execCommand(args: unknown): Promise<ToolResult> {
    const { command, cwd, timeout, env } = this.parseExecArgs(args)

    this.validateCommand(command)

    const proc = Bun.spawn(['sh', '-c', command], {
      cwd: cwd || this.config.cwd,
      env: { ...process.env, ...env },
      stdout: 'pipe',
      stderr: 'pipe',
    })

    const timeoutMs = timeout || this.config.defaultTimeout
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        proc.kill()
        reject(this.createError(`Command timed out after ${timeoutMs}ms`, 'TIMEOUT'))
      }, timeoutMs)
    })

    try {
      const [exitCode, stdout, stderr] = (await Promise.race([
        Promise.all([
          proc.exited,
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
        ]),
        timeoutPromise,
      ])) as [number, string, string]

      return {
        stdout,
        stderr,
        exitCode,
        success: exitCode === 0,
      }
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error) {
        throw error
      }
      throw this.createError(`Command execution failed: ${error}`, 'EXEC_FAILED')
    }
  }

  private async spawnCommand(args: unknown): Promise<ToolResult> {
    const { command, cwd, env } = this.parseSpawnArgs(args)

    this.validateCommand(command)

    if (this.activeProcesses.size >= this.config.maxConcurrentProcesses) {
      throw this.createError(
        `Maximum concurrent processes (${this.config.maxConcurrentProcesses}) reached`,
        'MAX_PROCESSES'
      )
    }

    const subprocess = Bun.spawn(['sh', '-c', command], {
      cwd: cwd || this.config.cwd,
      env: { ...process.env, ...env },
      stdout: 'pipe',
      stderr: 'pipe',
    })

    const pid = this.nextPid++
    const processInfo: ProcessInfo = {
      pid,
      command,
      startedAt: new Date(),
      subprocess,
    }

    this.activeProcesses.set(pid, processInfo)

    // Auto-cleanup when process exits
    subprocess.exited.then(() => {
      this.activeProcesses.delete(pid)
    })

    return {
      pid,
      command,
      startedAt: processInfo.startedAt.toISOString(),
    }
  }

  private async killProcess(args: unknown): Promise<ToolResult> {
    const { pid, signal } = this.parseKillArgs(args)

    const processInfo = this.activeProcesses.get(pid)
    if (!processInfo) {
      throw this.createError(`Process ${pid} not found`, 'PROCESS_NOT_FOUND')
    }

    try {
      const signalNum = signal === 'SIGKILL' ? 9 : signal === 'SIGINT' ? 2 : 15
      processInfo.subprocess.kill(signalNum)

      this.activeProcesses.delete(pid)

      return {
        pid,
        killed: true,
        signal: signal || 'SIGTERM',
      }
    } catch (error) {
      throw this.createError(`Failed to kill process ${pid}: ${error}`, 'KILL_FAILED')
    }
  }

  private parseExecArgs(args: unknown): {
    command: string
    cwd?: string
    timeout?: number
    env?: Record<string, string>
  } {
    if (!args || typeof args !== 'object') {
      throw this.createError('Invalid arguments', 'INVALID_ARGS')
    }

    const obj = args as Record<string, unknown>

    if (typeof obj.command !== 'string') {
      throw this.createError('command must be a string', 'INVALID_ARGS')
    }

    return {
      command: obj.command,
      cwd: typeof obj.cwd === 'string' ? obj.cwd : undefined,
      timeout: typeof obj.timeout === 'number' ? obj.timeout : undefined,
      env: obj.env && typeof obj.env === 'object' ? (obj.env as Record<string, string>) : undefined,
    }
  }

  private parseSpawnArgs(args: unknown): {
    command: string
    cwd?: string
    env?: Record<string, string>
  } {
    if (!args || typeof args !== 'object') {
      throw this.createError('Invalid arguments', 'INVALID_ARGS')
    }

    const obj = args as Record<string, unknown>

    if (typeof obj.command !== 'string') {
      throw this.createError('command must be a string', 'INVALID_ARGS')
    }

    return {
      command: obj.command,
      cwd: typeof obj.cwd === 'string' ? obj.cwd : undefined,
      env: obj.env && typeof obj.env === 'object' ? (obj.env as Record<string, string>) : undefined,
    }
  }

  private parseKillArgs(args: unknown): {
    pid: number
    signal?: 'SIGTERM' | 'SIGKILL' | 'SIGINT'
  } {
    if (!args || typeof args !== 'object') {
      throw this.createError('Invalid arguments', 'INVALID_ARGS')
    }

    const obj = args as Record<string, unknown>

    if (typeof obj.pid !== 'number') {
      throw this.createError('pid must be a number', 'INVALID_ARGS')
    }

    const validSignals = ['SIGTERM', 'SIGKILL', 'SIGINT']
    const signal = obj.signal as string | undefined

    if (signal && !validSignals.includes(signal)) {
      throw this.createError(`signal must be one of: ${validSignals.join(', ')}`, 'INVALID_ARGS')
    }

    return {
      pid: obj.pid,
      signal: signal as 'SIGTERM' | 'SIGKILL' | 'SIGINT' | undefined,
    }
  }

  private createError(message: string, code: string): ToolError {
    return {
      message,
      code,
    }
  }
}

/**
 * Factory function for creating plugin instance
 */
export function createShellPlugin(config?: ShellConfig): ToolPlugin {
  return new ShellPlugin(config)
}

export default createShellPlugin
