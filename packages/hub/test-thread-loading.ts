/**
 * Test script to reproduce and debug thread loading issue
 *
 * This script:
 * 1. Creates a database (in-memory by default)
 * 2. Starts the server
 * 3. Creates a thread via the API
 * 4. Fetches threads via the API
 * 5. Shows whether threads persist
 *
 * Run with: bun packages/hub/test-thread-loading.ts
 * Run with persistence: PERSIST=true bun packages/hub/test-thread-loading.ts
 */

import { createDatabase, setDatabase } from "./src/db/client";
import { createServer } from "./src/server";
import { createThread } from "./src/db/queries";

async function main() {
  console.log("=".repeat(60));
  console.log("Thread Loading Debug Test");
  console.log("=".repeat(60));
  console.log();

  // Check if we should use persistent storage
  const usePersistence = process.env.PERSIST === "true";
  const dataDir = usePersistence ? "./test-data" : undefined;

  console.log(`Mode: ${usePersistence ? "PERSISTENT" : "IN-MEMORY"}`);
  if (dataDir) {
    console.log(`Data directory: ${dataDir}`);
  }
  console.log();

  // Create database
  console.log("1. Creating database...");
  const db = await createDatabase(dataDir);
  setDatabase(db); // Set as global instance for query functions
  console.log("   ✓ Database initialized");
  console.log();

  // Create server
  console.log("2. Starting server...");
  const server = await createServer({
    db,
    port: 3000,
    hostname: "localhost",
    verbose: true,
  });
  console.log(
    `   ✓ Server running on http://${server.hostname}:${server.port}`,
  );
  console.log();

  // Wait for server to be ready
  console.log("   Waiting for server to be ready...");
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Verify server is responding
  try {
    const healthResp = await fetch("http://localhost:3000/health");
    if (healthResp.ok) {
      console.log("   ✓ Server is ready and responding");
    }
  } catch (e) {
    console.error("   ✗ Server not responding yet:", e);
    throw e;
  }

  try {
    // Create a test thread directly in database
    console.log("3. Creating test thread in database...");
    const thread = await createThread({
      sourceType: "user",
      sourceId: "cl_default",
      title: "Test Thread",
    });
    console.log("   ✓ Thread created:", thread.id);

    // Verify thread exists in database
    const dbCheck = await db.query("SELECT * FROM threads");
    console.log("   Database contains", dbCheck.rows.length, "thread(s) total");
    if (dbCheck.rows.length > 0) {
      console.log(
        "   Thread details from test DB:",
        JSON.stringify(dbCheck.rows[0], null, 2),
      );
    }
    console.log();

    // Test health endpoint first
    console.log("4a. Testing server health...");
    const healthResponse = await fetch("http://localhost:3000/health");
    const healthData = await healthResponse.json();
    console.log("   Health check:", healthData);
    console.log();

    // Fetch threads via API (simulating client)
    console.log(
      "4b. Fetching threads via API (GET /clients/cl_default/threads)...",
    );
    const response = await fetch(
      "http://localhost:3000/clients/cl_default/threads",
      {
        headers: {
          Authorization: "Bearer remy_ck_dev",
        },
      },
    );

    console.log("   Response status:", response.status, response.statusText);

    if (!response.ok) {
      console.error("   ✗ API request failed:", response.statusText);
      throw new Error(`API request failed: ${response.statusText}`);
    }

    const responseText = await response.text();
    console.log("   Response text:", responseText);

    const data = JSON.parse(responseText) as any;
    console.log("   Parsed data:", JSON.stringify(data, null, 2));
    console.log("   ✓ API returned", data.threads?.length || 0, "thread(s)");

    if (data.threads.length > 0) {
      console.log("   Thread details:");
      for (const t of data.threads) {
        console.log(
          `     - ${t.id}: "${t.title || "(no title)"}" (${t.sourceType}/${t.sourceId})`,
        );
      }
    } else {
      console.log("   ⚠ No threads returned (this is the bug!)");
    }
    console.log();

    // Summary
    console.log("=".repeat(60));
    console.log("SUMMARY");
    console.log("=".repeat(60));
    console.log(
      `Database mode: ${usePersistence ? "PERSISTENT" : "IN-MEMORY"}`,
    );
    console.log(`Threads created: 1`);
    console.log(`Threads fetched: ${data.threads.length}`);
    console.log(`Status: ${data.threads.length === 1 ? "✓ PASS" : "✗ FAIL"}`);
    console.log();

    if (!usePersistence && data.threads.length === 1) {
      console.log(
        "✓ IN-MEMORY mode works correctly (data exists in current session)",
      );
    } else if (!usePersistence && data.threads.length === 0) {
      console.log(
        "✗ IN-MEMORY mode - unexpected failure (should work within same session)",
      );
    } else if (usePersistence && data.threads.length === 1) {
      console.log("✓ PERSISTENT mode works correctly");
      console.log(
        "  To test persistence across restarts, run this script twice:",
      );
      console.log(
        "    1. PERSIST=true bun packages/hub/test-thread-loading.ts",
      );
      console.log("    2. Stop with Ctrl+C");
      console.log(
        "    3. PERSIST=true bun packages/hub/test-thread-loading.ts (again)",
      );
    }
    console.log();
  } finally {
    // Wait a bit for any pending logs
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Cleanup
    console.log("5. Cleaning up...");
    await server.stop();
    await db.close();
    console.log("   ✓ Cleanup complete");
    console.log();
  }

  process.exit(0);
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});
