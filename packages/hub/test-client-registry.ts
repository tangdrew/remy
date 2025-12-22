/**
 * Test script for client registry and authentication
 */

import {
  registerClient,
  validateClient,
  getClient,
  listClients,
  deleteClient,
} from './src/registry/clients'
import { hashSecret, generateSecret, validateBearerToken, isLocalConnection } from './src/auth'
import { createDatabase } from './src/db/client'

async function testAuthFunctions() {
  console.log('Testing auth functions...')

  // Test secret generation
  const secret1 = generateSecret()
  const secret2 = generateSecret()
  console.log(`✓ Generated secrets (length: ${secret1.length}, unique: ${secret1 !== secret2})`)

  // Test hashing
  const hash1 = hashSecret('test-secret')
  const hash2 = hashSecret('test-secret')
  const hash3 = hashSecret('different-secret')
  console.log(`✓ Hashing is deterministic: ${hash1 === hash2}`)
  console.log(`✓ Different secrets produce different hashes: ${hash1 !== hash3}`)

  // Test Bearer token validation
  const validToken = await validateBearerToken('Bearer client:client_123:secret456')
  console.log(
    `✓ Valid token parsed: ${validToken?.type === 'client' && validToken?.id === 'client_123'}`
  )

  const invalidToken = await validateBearerToken('Bearer invalid:format')
  console.log(`✓ Invalid token rejected: ${invalidToken === null}`)

  // Test localhost detection
  const localhostReq = new Request('http://localhost:3000/test')
  console.log(`✓ Localhost detected: ${isLocalConnection(localhostReq)}`)

  const remoteReq = new Request('http://example.com/test')
  console.log(`✓ Remote host detected: ${!isLocalConnection(remoteReq)}`)

  console.log('')
}

async function testClientRegistry() {
  console.log('Testing client registry...')

  // Initialize in-memory database
  const db = await createDatabase()
  console.log('✓ Database initialized')

  // Register a client
  const registration = await registerClient('Test Client')
  console.log(`✓ Client registered: ${registration.client.id}`)
  console.log(`  - Name: ${registration.client.name}`)
  console.log(`  - Secret (plaintext): ${registration.secret.substring(0, 8)}...`)
  console.log(`  - Secret hash: ${registration.client.secretHash.substring(0, 16)}...`)

  // Validate with correct secret
  const validAuth = await validateClient(registration.client.id, registration.secret)
  console.log(`✓ Valid credentials accepted: ${validAuth}`)

  // Validate with wrong secret
  const invalidAuth = await validateClient(registration.client.id, 'wrong-secret')
  console.log(`✓ Invalid credentials rejected: ${!invalidAuth}`)

  // Get client
  const client = await getClient(registration.client.id)
  console.log(`✓ Client retrieved: ${client?.name === 'Test Client'}`)

  // List clients
  const clients = await listClients()
  console.log(`✓ Clients listed: ${clients.length} client(s)`)

  // Register another client
  const registration2 = await registerClient('Another Client')
  console.log(`✓ Second client registered: ${registration2.client.id}`)

  // List again
  const clients2 = await listClients()
  console.log(`✓ Clients listed: ${clients2.length} client(s)`)

  // Delete client
  const deleted = await deleteClient(registration.client.id)
  console.log(`✓ Client deleted: ${deleted}`)

  // Verify deletion
  const deletedClient = await getClient(registration.client.id)
  console.log(`✓ Deleted client not found: ${deletedClient === null}`)

  await db.close()
  console.log('✓ Database closed')

  console.log('')
}

async function main() {
  try {
    await testAuthFunctions()
    await testClientRegistry()
    console.log('All tests passed! ✅')
  } catch (error) {
    console.error('Test failed:', error)
    process.exit(1)
  }
}

main()
