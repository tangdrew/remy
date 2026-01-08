/**
 * HubConnection - Manages HTTP polling connection to hub
 *
 * Handles:
 * - Initial connection and registration
 * - Task polling via HTTP long-polling
 * - Event sending via fetch
 * - Background heartbeat
 */

import type { WorkerCommand, WorkerEvent } from '@remy/core/protocol'

/**
 * Sleep helper for async delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Connection options
 */
export interface HubConnectionOptions {
  /** Hub base URL */
  hubUrl: string

  /** Worker identifier */
  workerId: string

  /** Worker authentication secret */
  workerSecret: string

  /** Callback for received commands */
  onCommand: (command: WorkerCommand) => void

  /** Optional error handler */
  onError?: (error: Error) => void
}

/**
 * Poll response from hub
 * Tasks come without 'type' field, we add it when processing
 */
interface PollResponse {
  tasks: Array<{
    callId: string
    tool: string
    arguments: unknown
    traceContext?: any
  }>
}

/**
 * Hub connection with HTTP polling and background heartbeat
 */
export class HubConnection {
  private readonly hubUrl: string
  private readonly workerId: string
  private readonly workerSecret: string
  private readonly onCommand: (command: WorkerCommand) => void
  private readonly onError: (error: Error) => void

  // Polling configuration
  private readonly pollInterval = 1000 // 1s between polls (hub does long-poll)
  private readonly heartbeatInterval = 30000 // 30s heartbeat interval

  // Connection state
  private running = false

  constructor(options: HubConnectionOptions) {
    this.hubUrl = options.hubUrl.replace(/\/$/, '') // Remove trailing slash
    this.workerId = options.workerId
    this.workerSecret = options.workerSecret
    this.onCommand = options.onCommand
    this.onError = options.onError || this.defaultErrorHandler
  }

  /**
   * Connection status
   */
  get isConnected(): boolean {
    return this.running
  }

  /**
   * Connect to hub and start receiving commands
   */
  async connect(): Promise<void> {
    if (this.running) {
      throw new Error('Already connected')
    }

    await this.start()
  }

  /**
   * Disconnect from hub and stop receiving commands
   */
  async disconnect(): Promise<void> {
    this.running = false
  }

  /**
   * Send event to hub
   * @param event - The event to send
   * @param extraHeaders - Optional additional headers (e.g., for trace context propagation)
   */
  async send(event: WorkerEvent, extraHeaders?: Record<string, string>): Promise<void> {
    if (!this.running) {
      throw new Error('Cannot send events when disconnected')
    }

    // Route to appropriate endpoint based on event type
    let url: string
    let method = 'POST'

    switch (event.type) {
      case 'register':
        url = `${this.hubUrl}/api/workers/register`
        break
      case 'heartbeat':
        url = `${this.hubUrl}/api/workers/${this.workerId}/heartbeat`
        break
      case 'tool.result':
        url = `${this.hubUrl}/api/workers/${this.workerId}/submit-result`
        break
      default:
        throw new Error(`Unknown event type: ${(event as any).type}`)
    }

    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        // Auth format: "Bearer worker:id:secret"
        Authorization: `Bearer worker:${this.workerId}:${this.workerSecret}`,
        ...extraHeaders,
      },
      body: JSON.stringify(event),
    })

    if (!response.ok) {
      const error = await this.parseErrorResponse(response)
      throw new Error(`Failed to send event: ${error}`)
    }
  }

  /**
   * Start polling and heartbeat loops
   */
  private async start(): Promise<void> {
    this.running = true
    // Start both loops without awaiting (they run in background)
    this.pollLoop()
    this.heartbeatLoop()
  }

  /**
   * Poll for tasks from hub
   */
  private async pollLoop(): Promise<void> {
    // Wait a bit for registration to complete before starting to poll
    await sleep(this.pollInterval)

    while (this.running) {
      try {
        const response = await fetch(`${this.hubUrl}/api/workers/${this.workerId}/poll-tasks`, {
          headers: {
            Authorization: `Bearer worker:${this.workerId}:${this.workerSecret}`,
          },
        })

        if (!response.ok) {
          // Don't log 401 errors - they happen briefly during startup before registration
          if (response.status !== 401) {
            const error = await this.parseErrorResponse(response)
            this.onError(new Error(`Poll failed: ${error}`))
          }
        } else {
          const data = (await response.json()) as PollResponse
          for (const task of data.tasks) {
            // Add type field if not present (hub returns callId, tool, arguments)
            const command: WorkerCommand = { type: 'tool.call', ...task }
            console.log(`[HubConnection] Received command: ${command.type}`)
            this.onCommand(command)
          }
        }
      } catch (error) {
        this.onError(error instanceof Error ? error : new Error(String(error)))
      }

      await sleep(this.pollInterval)
    }
  }

  /**
   * Send periodic heartbeats to hub
   */
  private async heartbeatLoop(): Promise<void> {
    while (this.running) {
      try {
        await fetch(`${this.hubUrl}/api/workers/${this.workerId}/heartbeat`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer worker:${this.workerId}:${this.workerSecret}`,
          },
        })
      } catch (error) {
        this.onError(
          error instanceof Error ? error : new Error(`Heartbeat failed: ${String(error)}`)
        )
      }

      await sleep(this.heartbeatInterval)
    }
  }

  /**
   * Parse error response from fetch
   */
  private async parseErrorResponse(response: Response): Promise<string> {
    try {
      const json = (await response.json()) as Record<string, any>
      return json.error?.message || json.message || response.statusText
    } catch {
      return response.statusText
    }
  }

  /**
   * Default error handler
   */
  private defaultErrorHandler = (error: Error): void => {
    console.error('[HubConnection]', error.message)
  }
}
