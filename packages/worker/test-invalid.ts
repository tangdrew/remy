import { loadConfig } from './src/config'

// Clear all env vars - should fail validation
delete process.env.REMY_WORKER_ID
delete process.env.REMY_WORKER_SECRET
delete process.env.REMY_HUB_URL
delete process.env.REMY_CONFIG

try {
  const _config = loadConfig()
  console.error('✗ Should have failed validation!')
  process.exit(1)
} catch (error) {
  console.log('✓ Validation correctly failed:')
  console.log((error as Error).message)
}
