/**
 * Manual test for HTTP server and StreamManager
 *
 * Run with: bun packages/hub/test-server.ts
 */

import { createDatabase, setDatabase } from "./src/db/client";
import { createServer } from "./src/server";

async function main() {
  console.log("Starting Remy Hub test server...\n");

  // Create database
  const db = await createDatabase();
  setDatabase(db); // Set as global instance for query functions
  console.log("✓ Database initialized");

  // Create server
  const server = await createServer({
    db,
    port: 3000,
    hostname: "localhost",
    verbose: true,
  });

  console.log(`✓ Server running on http://${server.hostname}:${server.port}`);
  console.log("\nEndpoints:");
  console.log("  GET  /health");
  console.log("  POST /worker/:workerId/connect");
  console.log("  POST /client/:clientId/connect");
  console.log("  POST /worker/:workerId/events");
  console.log("  POST /client/:clientId/commands");
  console.log("\nPress Ctrl+C to stop\n");

  // Graceful shutdown
  process.on("SIGINT", async () => {
    console.log("\n\nStopping server...");
    await server.stop();
    await db.close();
    console.log("✓ Shutdown complete");
    process.exit(0);
  });

  // Keep alive
  await new Promise(() => {});
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});
