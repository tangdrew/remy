# Worker Stream Connection

This module provides the `HubConnection` class for connecting workers to the hub using Server-Sent Events (SSE) and fetch.

## Overview

The `HubConnection` class manages bidirectional communication between a worker and the hub:

- **Receiving commands**: SSE stream from hub → worker
- **Sending events**: fetch POST from worker → hub
- **Automatic reconnection**: Exponential backoff on connection loss

## Usage

```typescript
import { HubConnection } from '@remy/worker'
import type { WorkerCommand, WorkerEvent } from '@remy/core/protocol'

// Create connection
const connection = new HubConnection({
  hubUrl: 'http://localhost:4567',
  workerId: 'wk_macbook',
  workerSecret: 'your-secret',
  onCommand: (command: WorkerCommand) => {
    // Handle commands from hub
    console.log('Received:', command)
  },
  onError: (error: Error) => {
    // Handle connection errors
    console.error('Error:', error.message)
  },
})

// Connect to hub
await connection.connect()

// Send events to hub
await connection.send({
  type: 'register',
  workerId: 'wk_macbook',
  tools: [...],
  capabilities: [...],
})

// Check connection status
if (connection.isConnected) {
  // ...
}

// Disconnect when done
await connection.disconnect()
```

## API

### Constructor Options

```typescript
interface HubConnectionOptions {
  // Required
  hubUrl: string // Hub base URL
  workerId: string // Worker identifier
  workerSecret: string // Authentication secret
  onCommand: (command: WorkerCommand) => void // Command handler

  // Optional
  onError?: (error: Error) => void // Error handler
  initialBackoff?: number // Initial backoff (default: 1000ms)
  maxBackoff?: number // Max backoff (default: 30000ms)
  backoffMultiplier?: number // Backoff multiplier (default: 2)
}
```

### Methods

#### `connect(): Promise<void>`

Establishes connection to hub via SSE. Throws if already connected.

#### `disconnect(): Promise<void>`

Closes connection and cancels any pending reconnection attempts.

#### `send(event: WorkerEvent): Promise<void>`

Sends event to hub via POST. Throws if not connected.

#### `isConnected: boolean`

Returns `true` if currently connected to hub.

## Reconnection Behavior

The connection automatically reconnects on unexpected disconnection using exponential backoff:

1. Connection lost → enter `reconnecting` state
2. Wait `initialBackoff * backoffMultiplier^(attempts-1)` ms (capped at `maxBackoff`)
3. Attempt reconnection
4. On success → reset attempts, return to `connected`
5. On failure → increment attempts, repeat from step 2

The backoff sequence with defaults (1s initial, 2x multiplier, 30s max):

- Attempt 1: 1s
- Attempt 2: 2s
- Attempt 3: 4s
- Attempt 4: 8s
- Attempt 5: 16s
- Attempt 6+: 30s (capped)

To disable automatic reconnection, call `disconnect()` in the error handler.

## Connection States

- `disconnected`: Not connected, no pending reconnection
- `connecting`: Initial connection in progress
- `connected`: Active connection, receiving commands
- `reconnecting`: Connection lost, waiting to reconnect

## Hub Endpoints

The connection expects these hub endpoints:

- `GET /workers/:workerId/commands?auth=:secret` - SSE stream for commands
- `POST /workers/:workerId/events` - Accept worker events

## Error Handling

Errors are reported via the `onError` callback:

- Connection failures during `connect()`
- Parsing errors for received commands
- Unexpected disconnections
- Reconnection attempts

The default error handler logs to console. Provide a custom handler for different behavior.

## Implementation Notes

- SSE authentication uses URL param because EventSource doesn't support custom headers
- fetch authentication uses standard Authorization header
- Trailing slashes in `hubUrl` are automatically removed
- EventSource's built-in reconnection is disabled in favor of controlled reconnection
- All state transitions are atomic to prevent race conditions
