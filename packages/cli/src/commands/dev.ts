/**
 * Dev Command - Start all Remy components in one process
 *
 * This command starts:
 * 1. OpenCode server (LLM orchestration sidecar)
 * 2. Hub server (database + SSE endpoints + MCP server)
 * 3. Worker runtime (plugin loading + tool execution)
 * 4. Client TUI (terminal interface) - TODO: Phase 5
 *
 * Features:
 * - Single process for easy development
 * - Graceful shutdown on SIGINT/SIGTERM
 * - Coordinated startup/teardown
 * - Shared logging
 */

import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { spawn, type Subprocess } from "bun";
import { createServer } from "@remy/hub";
import { createDatabase, setDatabase } from "@remy/hub/db";
import { WorkerRuntime } from "@remy/worker";
import { Command } from "commander";

interface DevOptions {
  port?: string;
  hubUrl?: string;
  verbose?: boolean;
  dataDir?: string;
  inMemory?: boolean;
  opencodePort?: string;
  noOpencode?: boolean;
}

/**
 * Wait for OpenCode server to be ready
 */
async function waitForOpenCode(
  url: string,
  timeoutMs = 30000,
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) {
        return true;
      }
    } catch {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

/**
 * Start all components in development mode
 */
async function startDev(options: DevOptions): Promise<void> {
  const port = options.port ? parseInt(options.port, 10) : 3000;
  const hubUrl = options.hubUrl ?? `http://localhost:${port}`;
  const verbose = options.verbose ?? false;
  const opencodePort = options.opencodePort
    ? parseInt(options.opencodePort, 10)
    : 4096;
  const opencodeUrl = `http://localhost:${opencodePort}`;
  const skipOpencode = options.noOpencode ?? false;

  // Determine data directory for persistent storage
  const defaultDataDir = join(process.cwd(), ".data");
  const dataDir = options.inMemory
    ? undefined
    : (options.dataDir ?? defaultDataDir);

  console.log("🚀 Starting Remy in development mode...\n");

  // Track components for graceful shutdown
  let opencodeProcess: Subprocess | null = null;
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

      // Finally stop OpenCode sidecar
      if (opencodeProcess) {
        console.log("🤖 Stopping OpenCode...");
        opencodeProcess.kill();
        console.log("✅ OpenCode stopped");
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
    // 1. Start OpenCode sidecar (if not disabled)
    if (!skipOpencode) {
      console.log("🤖 Starting OpenCode server...");

      // Check if opencode command exists
      const whichResult = spawn(["which", "opencode"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      await whichResult.exited;

      if (whichResult.exitCode !== 0) {
        console.log(
          "⚠️  OpenCode not found in PATH. Install with: npm install -g opencode",
        );
        console.log("   Continuing without OpenCode (LLM processing disabled)");
      } else {
        opencodeProcess = spawn(
          ["opencode", "serve", "--port", String(opencodePort)],
          {
            stdout: verbose ? "inherit" : "ignore",
            stderr: verbose ? "inherit" : "pipe",
          },
        );

        // Wait for OpenCode to be ready
        const ready = await waitForOpenCode(opencodeUrl);
        if (ready) {
          console.log(
            `✅ OpenCode server running on http://localhost:${opencodePort}\n`,
          );
          // Set environment variable for hub to use
          process.env.OPENCODE_URL = opencodeUrl;
        } else {
          console.log("⚠️  OpenCode failed to start within timeout");
          console.log(
            "   Continuing without OpenCode (LLM processing disabled)",
          );
          opencodeProcess.kill();
          opencodeProcess = null;
        }
      }
    } else {
      console.log("⏭️  Skipping OpenCode (--no-opencode flag set)\n");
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

    const db = await createDatabase(dataDir);
    setDatabase(db); // Set as global instance for query functions

    hubServer = await createServer({
      db,
      port,
      hostname: "localhost",
      verbose,
      opencodeUrl: process.env.OPENCODE_URL,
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

    // 4. TODO: Start Client TUI (Phase 5)
    // console.log('🖥️  Starting client TUI...')
    // const client = await startClient({ hubUrl })
    // console.log('✅ Client started\n')

    console.log("━".repeat(50));
    console.log("✨ Remy is ready!");
    console.log("━".repeat(50));
    if (opencodeProcess) {
      console.log(`OpenCode: http://localhost:${opencodePort}`);
    }
    console.log(`Hub:      http://localhost:${port}`);
    console.log(
      `Worker:   Connected (${workerRuntime.getStats().toolCount} tools)`,
    );
    console.log("━".repeat(50));
    console.log("\nPress Ctrl+C to stop\n");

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
    if (opencodeProcess) {
      opencodeProcess.kill();
    }

    process.exit(1);
  }
}

/**
 * Dev command definition
 */
export const devCommand = new Command("dev")
  .description("Start OpenCode, hub, worker, and client in development mode")
  .option("-p, --port <port>", "Hub server port", "3000")
  .option("--opencode-port <port>", "OpenCode server port", "4096")
  .option("--no-opencode", "Skip starting OpenCode sidecar")
  .option("--hub-url <url>", "Hub URL for worker connection")
  .option("-v, --verbose", "Enable verbose logging", false)
  .option(
    "--data-dir <path>",
    "Directory for persistent database storage",
    ".data",
  )
  .option("--in-memory", "Use in-memory database (no persistence)", false)
  .action(startDev);
