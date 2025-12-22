import { loadConfig } from "./src/config"

// Clear env vars to test YAML only
delete process.env.REMY_WORKER_ID
delete process.env.REMY_WORKER_SECRET
delete process.env.REMY_HUB_URL

process.env.REMY_CONFIG = "./test-worker.yaml"

try {
  const config = loadConfig()
  console.log("✓ YAML config loaded successfully:")
  console.log(JSON.stringify(config, null, 2))
} catch (error) {
  console.error("✗ Config loading failed:")
  console.error(error)
  process.exit(1)
}
