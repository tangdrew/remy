/**
 * HubConnection - Manages SSE/fetch connection to hub
 *
 * Handles:
 * - Initial connection and registration
 * - Command streaming via SSE
 * - Event sending via fetch
 * - Automatic reconnection with exponential backoff
 */

import type { WorkerCommand, WorkerEvent } from '@remy/core/protocol'
import { EventSource as EventSourcePolyfill } from 'eventsource'

// Use polyfill for Node/Bun environments
const EventSourceImpl =
  typeof globalThis.EventSource !== 'undefined' ? globalThis.EventSource : EventSourcePolyfill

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

  /** Initial backoff delay in ms (default: 1000) */
  initialBackoff?: number

  /** Max backoff delay in ms (default: 30000) */
  maxBackoff?: number

  /** Backoff multiplier (default: 2) */
  backoffMultiplier?: number
}

/**
 * Connection state
 */
type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

/**
 * Hub connection with SSE streaming and automatic reconnection
 */
export class HubConnection {
  private readonly hubUrl: string
  private readonly workerId: string
  private readonly workerSecret: string
  private readonly onCommand: (command: WorkerCommand) => void
  private readonly onError: (error: Error) => void

  // Backoff configuration
  private readonly initialBackoff: number
  private readonly maxBackoff: number
  private readonly backoffMultiplier: number

  // Connection state
  private state: ConnectionState = 'disconnected'
  private eventSource: EventSource | null = null
  private currentBackoff: number
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempts = 0

  constructor(options: HubConnectionOptions) {
    this.hubUrl = options.hubUrl.replace(/\/$/, '') // Remove trailing slash
    this.workerId = options.workerId
    this.workerSecret = options.workerSecret
    this.onCommand = options.onCommand
    this.onError = options.onError || this.defaultErrorHandler

    this.initialBackoff = options.initialBackoff ?? 1000
    this.maxBackoff = options.maxBackoff ?? 30000
    this.backoffMultiplier = options.backoffMultiplier ?? 2
    this.currentBackoff = this.initialBackoff
  }

  /**
   * Connection status
   */
  get isConnected(): boolean {
    return this.state === 'connected'
  }

  /**
   * Connect to hub and start receiving commands
   */
  async connect(): Promise<void> {
    if (this.state !== 'disconnected') {
      throw new Error(`Cannot connect from state: ${this.state}`)
    }

    this.state = 'connecting'

    try {
      await this.establishConnection()
    } catch (error) {
      this.state = 'disconnected'
      throw error
    }
  }

  /**
   * Disconnect from hub and stop receiving commands
   */
  async disconnect(): Promise<void> {
    // Clear any pending reconnection
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }

    // Close event source
    if (this.eventSource) {
      this.eventSource.close()
      this.eventSource = null
    }

    this.state = 'disconnected'
    this.reconnectAttempts = 0
    this.currentBackoff = this.initialBackoff
  }

  /**
   * Send event to hub
   * @param event - The event to send
   * @param extraHeaders - Optional additional headers (e.g., for trace context propagation)
   */
  async send(event: WorkerEvent, extraHeaders?: Record<string, string>): Promise<void> {
    if (this.state !== 'connected') {
      throw new Error(`Cannot send events when ${this.state}`)
    }

    const response = await fetch(`${this.hubUrl}/workers/${this.workerId}/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.workerSecret}`,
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
   * Establish SSE connection to receive commands
   */
  private async establishConnection(): Promise<void> {
    const url = new URL(`${this.hubUrl}/workers/${this.workerId}/commands`)

    // Create EventSource with auth via URL param (SSE doesn't support custom headers)
    url.searchParams.set('auth', this.workerSecret)

    this.eventSource = new EventSourceImpl(url.toString()) as EventSource

    // Wait for initial connection or error
    await new Promise<void>((resolve, reject) => {
      const eventSource = this.eventSource!

      const onOpen = () => {
        eventSource.removeEventListener('open', onOpen)
        eventSource.removeEventListener('error', onError)

        this.state = 'connected'
        this.reconnectAttempts = 0
        this.currentBackoff = this.initialBackoff

        // Set up ongoing handlers
        this.setupEventHandlers()

        resolve()
      }

      const onError = () => {
        eventSource.removeEventListener('open', onOpen)
        eventSource.removeEventListener('error', onError)

        eventSource.close()
        this.eventSource = null

        reject(new Error('Failed to establish SSE connection'))
      }

      eventSource.addEventListener('open', onOpen)
      eventSource.addEventListener('error', onError)
    })
  }

  /**
   * Set up event handlers for ongoing connection
   */
  private setupEventHandlers(): void {
    if (!this.eventSource) return

    // Helper to handle command parsing
    const handleCommand = (event: MessageEvent) => {
      try {
        const command = JSON.parse(event.data as string) as WorkerCommand
        console.log(`[HubConnection] Received command: ${command.type}`)
        this.onCommand(command)
      } catch (error) {
        this.onError(new Error(`Failed to parse command: ${error}`))
      }
    }

    // Listen for specific named events (SSE sends event: tool.call, event: tool.cancel, etc.)
    // These are the commands the hub sends to workers
    this.eventSource.addEventListener('tool.call', handleCommand as EventListener)
    this.eventSource.addEventListener('tool.cancel', handleCommand as EventListener)

    // Also listen for generic 'message' events (fallback for events without event: field)
    this.eventSource.addEventListener('message', handleCommand as EventListener)

    // Ignore keepalive pings (don't log them as they're just for connection health)
    this.eventSource.addEventListener('ping', () => {
      // Ping received - connection is healthy
    })

    // Log connection confirmation
    this.eventSource.addEventListener('connected', ((event: MessageEvent) => {
      console.log('[HubConnection] SSE connection confirmed:', event.data)
    }) as EventListener)

    // Connection errors
    this.eventSource.addEventListener('error', () => {
      // EventSource automatically tries to reconnect, but we want controlled reconnection
      this.handleDisconnect()
    })
  }

  /**
   * Handle unexpected disconnection
   */
  private handleDisconnect(): void {
    if (this.state === 'disconnected') {
      // Already disconnected intentionally
      return
    }

    // Close current connection
    if (this.eventSource) {
      this.eventSource.close()
      this.eventSource = null
    }

    this.state = 'reconnecting'
    this.reconnectAttempts++

    const delay = Math.min(
      this.currentBackoff * this.backoffMultiplier ** (this.reconnectAttempts - 1),
      this.maxBackoff
    )

    this.onError(
      new Error(`Connection lost, reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`)
    )

    this.reconnectTimer = setTimeout(() => {
      this.attemptReconnect()
    }, delay)
  }

  /**
   * Attempt to reconnect after backoff
   */
  private async attemptReconnect(): Promise<void> {
    this.reconnectTimer = null

    try {
      await this.establishConnection()
    } catch (_error) {
      // Connection failed, handleDisconnect will schedule another attempt
      this.handleDisconnect()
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
