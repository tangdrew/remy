/**
 * Manual test for HubConnection
 * Run with: bun run packages/worker/test-connection.ts
 */

import type { WorkerCommand } from '@remy/core/protocol'
import { HubConnection } from './src/stream/connection'

async function testConnection() {
  console.log('Testing HubConnection...\n')

  const connection = new HubConnection({
    hubUrl: 'http://localhost:4567',
    workerId: 'test-worker-1',
    workerSecret: 'test-secret',
    onCommand: (command: WorkerCommand) => {
      console.log('Received command:', command)
    },
    onError: (error: Error) => {
      console.error('Connection error:', error.message)
    },
  })

  console.log('Initial state - isConnected:', connection.isConnected)

  try {
    console.log('\nAttempting to connect to hub...')
    await connection.connect()
    console.log('Connected! isConnected:', connection.isConnected)

    // Keep alive for a bit to receive commands
    console.log('\nListening for commands (press Ctrl+C to exit)...')

    // Handle cleanup on exit
    process.on('SIGINT', async () => {
      console.log('\n\nDisconnecting...')
      await connection.disconnect()
      console.log('Disconnected. isConnected:', connection.isConnected)
      process.exit(0)
    })
  } catch (error) {
    console.error('Connection failed:', error)
    process.exit(1)
  }
}

// Run if executed directly
if (import.meta.main) {
  testConnection()
}
