/**
 * Database Reset Utility
 *
 * Resets the LiveStore database by deleting all data files.
 * This includes:
 * - Hub's SQLite database files in .data/
 * - Web client's OPFS storage (handled separately in browser)
 *
 * Usage:
 *   bun run packages/hub/src/db/reset.ts [--data-dir <path>]
 */

import { existsSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";

interface ResetOptions {
  dataDir?: string;
  verbose?: boolean;
}

/**
 * Reset the hub's LiveStore database
 *
 * @param options - Reset options
 * @returns Summary of what was deleted
 */
export function resetDatabase(options: ResetOptions = {}): {
  deleted: string[];
  errors: string[];
} {
  const dataDir = options.dataDir ?? join(process.cwd(), ".data");
  const verbose = options.verbose ?? true;
  const deleted: string[] = [];
  const errors: string[] = [];

  if (verbose) {
    console.log(`[reset] Checking data directory: ${dataDir}`);
  }

  if (!existsSync(dataDir)) {
    if (verbose) {
      console.log(`[reset] Data directory does not exist, nothing to reset`);
    }
    return { deleted, errors };
  }

  try {
    // List contents before deletion
    const contents = readdirSync(dataDir);
    if (verbose) {
      console.log(`[reset] Found ${contents.length} items in data directory:`);
      for (const item of contents) {
        console.log(`  - ${item}`);
      }
    }

    // Delete the entire data directory
    rmSync(dataDir, { recursive: true, force: true });
    deleted.push(dataDir);

    if (verbose) {
      console.log(`[reset] Successfully deleted: ${dataDir}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    errors.push(`Failed to delete ${dataDir}: ${message}`);
    if (verbose) {
      console.error(`[reset] Error: ${message}`);
    }
  }

  return { deleted, errors };
}

/**
 * Generate instructions for resetting client-side storage
 */
export function getClientResetInstructions(): string {
  return `
To reset the web client's LiveStore database:

1. Open your browser's DevTools (F12)
2. Go to Application tab > Storage
3. Clear "Origin Private File System" (OPFS) for localhost:3000
4. Refresh the page

Or use this JavaScript in the console:
  const root = await navigator.storage.getDirectory();
  for await (const name of root.keys()) {
    await root.removeEntry(name, { recursive: true });
  }
  location.reload();
`.trim();
}

// CLI entry point
if (import.meta.main) {
  const args = process.argv.slice(2);
  let dataDir: string | undefined;

  // Parse --data-dir argument
  const dataDirIndex = args.indexOf("--data-dir");
  if (dataDirIndex !== -1 && args[dataDirIndex + 1]) {
    dataDir = args[dataDirIndex + 1];
  }

  console.log("=".repeat(50));
  console.log("LiveStore Database Reset Utility");
  console.log("=".repeat(50));
  console.log();

  // Reset hub database
  console.log("[Hub Database]");
  const result = resetDatabase({ dataDir, verbose: true });

  if (result.deleted.length > 0) {
    console.log();
    console.log(`Deleted ${result.deleted.length} item(s)`);
  }

  if (result.errors.length > 0) {
    console.log();
    console.log("Errors:");
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
  }

  console.log();
  console.log("=".repeat(50));
  console.log("[Web Client Database]");
  console.log("=".repeat(50));
  console.log(getClientResetInstructions());
  console.log();

  // Exit with error code if there were errors
  if (result.errors.length > 0) {
    process.exit(1);
  }
}
