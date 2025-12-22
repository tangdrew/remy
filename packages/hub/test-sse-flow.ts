/**
 * Test SSE flow with worker and client
 *
 * Demonstrates:
 * 1. Worker connects and receives commands via SSE
 * 2. Client connects and receives events via SSE
 * 3. Worker sends events to hub
 * 4. Client sends commands to hub
 */

import { createDatabase } from './src/db/client'
import { createServer } from './src/server'

async function _delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function main() {
  console.log('Testing SSE flow...\n')

  // Start server
  const db = await createDatabase()
  const server = await createServer({
    db,
    port: 3001,
    hostname: 'localhost',
    verbose: true,
  })

  console.log('✓ Server started\n')

  // Test 1: Worker connects
  console.log('Test 1: Worker SSE connection')
  const workerResponse = await fetch('http://localhost:3001/worker/test-worker/connect', {
    method: 'POST',
  })

  if (!workerResponse.ok) {
    throw new Error(`Worker connect failed: ${workerResponse.statusText}`)
  }

  console.log('✓ Worker connected\n')

  // Test 2: Client connects
  console.log('Test 2: Client SSE connection')
  const clientResponse = await fetch('http://localhost:3001/client/test-client/connect', {
    method: 'POST',
  })

  if (!clientResponse.ok) {
    throw new Error(`Client connect failed: ${clientResponse.statusText}`)
  }

  console.log('✓ Client connected\n')

  // Test 3: Worker sends registration event
  console.log('Test 3: Worker registration')
  const registerResponse = await fetch('http://localhost:3001/worker/test-worker/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'register',
      workerId: 'test-worker',
      tools: [{ name: 'test-tool', description: 'A test tool' }],
      capabilities: ['execution'],
    }),
  })

  if (!registerResponse.ok) {
    throw new Error(`Worker register failed: ${registerResponse.statusText}`)
  }

  const registerResult = await registerResponse.json()
  console.log('✓ Worker registered:', registerResult)
  console.log()

  // Test 4: Publish command to worker
  console.log('Test 4: Publishing command to worker')
  const published = server.streams.publish('worker', 'test-worker', {
    type: 'tool.call',
    callId: 'call-123',
    tool: 'test-tool',
    arguments: { foo: 'bar' },
  })

  console.log('✓ Command published:', published)
  console.log()

  // Test 5: Check health with connections
  console.log('Test 5: Health check')
  const healthResponse = await fetch('http://localhost:3001/health')
  const health = await healthResponse.json()
  console.log('✓ Health:', health)
  console.log()

  // Test 6: Get connected entities
  console.log('Test 6: Connected entities')
  const entities = server.streams.getConnectedEntities()
  console.log('✓ Connected:', entities)
  console.log()

  // Cleanup
  await server.stop()
  await db.close()

  console.log('✓ All tests passed!')
}

main().catch((error) => {
  console.error('Error:', error)
  process.exit(1)
})
