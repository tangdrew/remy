/**
 * Simple test for config loader
 */
import { loadConfig, type WorkerConfig } from "./src/config"

// Test with environment variables
process.env.REMY_WORKER_ID = "wk_test"
process.env.REMY_WORKER_SECRET = "test_secret_123"

try {
  const config = loadConfig()
  console.log("✓ Config loaded successfully:")
  console.log(JSON.stringify(config, null, 2))
} catch (error) {
  console.error("✗ Config loading failed:")
  console.error(error)
  process.exit(1)
}
