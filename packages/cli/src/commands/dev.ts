/**
 * Dev Command - Start all Remy components in one process
 *
 * This command starts:
 * 1. Durable Streams server (in-memory event log for sync)
 * 2. Hub server (database + SSE endpoints + sync proxy)
 * 3. Worker runtime (plugin loading + tool execution)
 * 4. Client TUI (terminal interface) - run separately with `bun client`
 *
 * Features:
 * - Single process for easy development
 * - Graceful shutdown on SIGINT/SIGTERM
 * - Coordinated startup/teardown
 * - Full sync support between hub and client
 */

import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "@remy/hub";
import { createStore, setStore } from "@remy/hub/db/client";
import {
  createDevDurableStreamsServer,
  type DevDurableStreamsServer,
} from "@remy/hub/durable-streams-dev";
import { WorkerRuntime } from "@remy/worker";
import { Command } from "commander";

interface DevOptions {
  port?: string;
  hubUrl?: string;
  verbose?: boolean;
  dataDir?: string;
  inMemory?: boolean;
  dsPort?: string;
  noSync?: boolean;
}

/**
 * Start all components in development mode
 */
async function startDev(options: DevOptions): Promise<void> {
  const port = options.port ? parseInt(options.port, 10) : 3000;
  const hubUrl = options.hubUrl ?? `http://localhost:${port}`;
  const verbose = options.verbose ?? false;
  const dsPort = options.dsPort ? parseInt(options.dsPort, 10) : 4437;
  const skipSync = options.noSync ?? false;

  // Determine data directory for persistent storage
  const defaultDataDir = join(process.cwd(), ".data");
  const dataDir = options.inMemory
    ? undefined
    : (options.dataDir ?? defaultDataDir);

  console.log("🚀 Starting Remy in development mode...\n");

  // Track components for graceful shutdown
  let dsServer: DevDurableStreamsServer | null = null;
  let hubServer: Awaited<ReturnType<typeof createServer>> | null = null;
  let workerRuntime: WorkerRuntime | null = null;
  let isShuttingDown = false;

  /**
   * Graceful shutdown handler
   */
  const shutdown = async (signal: string) => {
    if (isShuttingDown) {
      console.log("⚠️  Forced shutdown...");
      process.exit(1);
    }

    isShuttingDown = true;
    console.log(`\n📡 Received ${signal}, shutting down gracefully...`);

    try {
      // Stop worker first (so it can finish active tool calls)
      if (workerRuntime) {
        console.log("🔧 Stopping worker...");
        await workerRuntime.stop();
        console.log("✅ Worker stopped");
      }

      // Then stop hub
      if (hubServer) {
        console.log("🏢 Stopping hub...");
        await hubServer.stop();
        console.log("✅ Hub stopped");
      }

      // Stop Durable Streams server
      if (dsServer) {
        console.log("📦 Stopping Durable Streams...");
        await dsServer.stop();
        console.log("✅ Durable Streams stopped");
      }

      console.log("👋 Goodbye!\n");
      process.exit(0);
    } catch (error) {
      console.error("❌ Error during shutdown:", error);
      process.exit(1);
    }
  };

  // Setup signal handlers
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  try {
    // 1. Start Durable Streams server (for sync)
    if (!skipSync) {
      console.log("📦 Starting Durable Streams server...");
      dsServer = await createDevDurableStreamsServer({ port: dsPort });
      console.log(`✅ Durable Streams running on ${dsServer.url}\n`);

      // Set environment for client to enable sync
      process.env.REMY_SYNC_ENABLED = "1";
    } else {
      console.log("⏭️  Skipping Durable Streams (--no-sync flag set)\n");
    }

    // 2. Start Hub Server
    console.log("🏢 Starting hub server...");

    // Create data directory if using persistent storage
    if (dataDir) {
      if (!existsSync(dataDir)) {
        mkdirSync(dataDir, { recursive: true });
      }
      console.log(`📁 Using persistent database at ${dataDir}`);
    } else {
      console.log("💾 Using in-memory database (data will not persist)");
    }

    // Create store WITH sync enabled so events are pushed to Durable Streams
    // This allows clients (web, TUI) to sync data from the hub via /sync/* proxy
    const { createHubSync } = await import("@remy/hub/sync");

    const syncOptions = dsServer
      ? createHubSync({
          durableStreamsUrl: dsServer.url,
          durableStreamsToken: "",
          hubBaseUrl: hubUrl,
        }).syncOptions
      : undefined;

    if (syncOptions) {
      console.log(
        "📡 Hub sync enabled - events will be pushed to Durable Streams",
      );
    }

    const store = await createStore(dataDir, syncOptions);
    setStore(store); // Set as global instance for query functions

    hubServer = await createServer({
      store,
      port,
      hostname: "localhost",
      verbose,
      // Pass full sync config so server mounts the proxy routes
      sync: dsServer
        ? {
            durableStreamsUrl: dsServer.url,
            durableStreamsToken: "",
            hubBaseUrl: hubUrl,
          }
        : undefined,
    });
    console.log(`✅ Hub server running on http://localhost:${port}\n`);

    // 3. Start Worker Runtime with dev defaults
    console.log("🔧 Starting worker...");
    // Set dev defaults via environment if not already set
    if (!process.env.REMY_WORKER_ID) {
      process.env.REMY_WORKER_ID = "dev-worker-1";
    }
    if (!process.env.REMY_WORKER_SECRET) {
      process.env.REMY_WORKER_SECRET = "dev-secret-change-in-production";
    }
    if (!process.env.REMY_HUB_URL) {
      process.env.REMY_HUB_URL = hubUrl;
    }

    workerRuntime = new WorkerRuntime();
    await workerRuntime.start();
    console.log("✅ Worker started\n");

    // 4. Client TUI - run separately with `bun client`

    console.log("━".repeat(50));
    console.log("✨ Remy is ready!");
    console.log("━".repeat(50));
    if (dsServer) {
      console.log(`DurableStreams: ${dsServer.url}`);
    }
    console.log(`Hub:      http://localhost:${port}`);
    if (dsServer) {
      console.log(`Sync:     Enabled at /sync/*`);
    }
    console.log(
      `Worker:   Connected (${workerRuntime.getStats().toolCount} tools)`,
    );
    console.log("━".repeat(50));
    console.log("\nRun `bun client` in another terminal to start the TUI");
    console.log("Press Ctrl+C to stop\n");

    // Keep process alive
    await new Promise(() => {}); // Never resolves
  } catch (error) {
    console.error("❌ Failed to start dev mode:", error);

    // Clean up on error
    if (workerRuntime) {
      await workerRuntime.stop().catch(console.error);
    }
    if (hubServer) {
      await hubServer.stop().catch(console.error);
    }
    if (dsServer) {
      await dsServer.stop().catch(console.error);
    }

    process.exit(1);
  }
}

/**
 * Dev command definition
 */
export const devCommand = new Command("dev")
  .description("Start all Remy services in development mode (DS, hub, worker)")
  .option("-p, --port <port>", "Hub server port", "3100")
  .option("--ds-port <port>", "Durable Streams server port", "4437")
  .option("--no-sync", "Disable sync (skip Durable Streams)")
  .option("--hub-url <url>", "Hub URL for worker connection")
  .option("-v, --verbose", "Enable verbose logging", false)
  .option(
    "--data-dir <path>",
    "Directory for persistent database storage",
    ".data",
  )
  .option("--in-memory", "Use in-memory database (no persistence)", false)
  .action(startDev);
