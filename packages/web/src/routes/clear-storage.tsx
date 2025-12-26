/**
 * Clear Storage Utility
 *
 * Visit /clear-storage to clear OPFS and reset LiveStore
 * This page does NOT load the LiveStore provider, so it can clear locked files.
 */

import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

export const Route = createFileRoute("/clear-storage")({
  component: ClearStoragePage,
});

function ClearStoragePage() {
  const [status, setStatus] = useState<string>("Ready to clear storage");
  const [logs, setLogs] = useState<string[]>([]);

  const addLog = (msg: string) => {
    setLogs((prev) => [...prev, `${new Date().toLocaleTimeString()}: ${msg}`]);
  };

  const clearOPFS = async () => {
    setStatus("Clearing OPFS...");
    addLog("Starting OPFS clear...");

    try {
      const root = await navigator.storage.getDirectory();
      const entries: string[] = [];

      // List all entries first
      for await (const [name] of root.entries()) {
        entries.push(name);
      }

      addLog(`Found ${entries.length} entries: ${entries.join(", ")}`);

      // Delete each entry
      for (const name of entries) {
        try {
          await root.removeEntry(name, { recursive: true });
          addLog(`Deleted: ${name}`);
        } catch (err) {
          addLog(`Failed to delete ${name}: ${err}`);
        }
      }

      setStatus("OPFS cleared successfully!");
      addLog("OPFS clear complete!");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(`Error: ${msg}`);
      addLog(`Error: ${msg}`);
    }
  };

  const clearAllStorage = async () => {
    setStatus("Clearing all storage...");
    addLog("Starting full storage clear...");

    // Clear localStorage
    try {
      localStorage.clear();
      addLog("localStorage cleared");
    } catch (err) {
      addLog(`localStorage error: ${err}`);
    }

    // Clear sessionStorage
    try {
      sessionStorage.clear();
      addLog("sessionStorage cleared");
    } catch (err) {
      addLog(`sessionStorage error: ${err}`);
    }

    // Clear IndexedDB
    try {
      const dbs = await indexedDB.databases();
      for (const db of dbs) {
        if (db.name) {
          indexedDB.deleteDatabase(db.name);
          addLog(`Deleted IndexedDB: ${db.name}`);
        }
      }
    } catch (err) {
      addLog(`IndexedDB error: ${err}`);
    }

    // Clear OPFS
    await clearOPFS();

    setStatus("All storage cleared! Refresh to restart.");
  };

  const unregisterWorkers = async () => {
    setStatus("Unregistering service workers...");
    addLog("Unregistering service workers...");

    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const registration of registrations) {
        await registration.unregister();
        addLog(`Unregistered: ${registration.scope}`);
      }
      addLog(`Unregistered ${registrations.length} service workers`);
    } catch (err) {
      addLog(`Service worker error: ${err}`);
    }

    setStatus("Service workers unregistered");
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <h1 className="text-3xl font-bold mb-2">Clear Storage</h1>
      <p className="text-muted-foreground mb-6">
        Use this page to clear OPFS and other browser storage.
        <br />
        <strong>Note:</strong> Close other localhost:3000 tabs first to release
        file locks.
      </p>

      <div className="space-y-4 mb-8">
        <button
          type="button"
          onClick={clearOPFS}
          className="w-full px-4 py-3 bg-yellow-600 text-white rounded hover:bg-yellow-700"
        >
          Clear OPFS Only
        </button>

        <button
          type="button"
          onClick={unregisterWorkers}
          className="w-full px-4 py-3 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Unregister Service Workers
        </button>

        <button
          type="button"
          onClick={clearAllStorage}
          className="w-full px-4 py-3 bg-red-600 text-white rounded hover:bg-red-700"
        >
          Clear ALL Storage (localStorage, IndexedDB, OPFS)
        </button>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full px-4 py-3 bg-green-600 text-white rounded hover:bg-green-700"
        >
          Refresh Page
        </button>
      </div>

      <div className="border rounded-lg p-4">
        <div className="font-semibold mb-2">Status: {status}</div>
        <div className="bg-muted rounded p-2 max-h-60 overflow-auto">
          <pre className="text-xs">
            {logs.length === 0 ? "No logs yet..." : logs.join("\n")}
          </pre>
        </div>
      </div>

      <div className="mt-8 text-sm text-muted-foreground">
        <h3 className="font-semibold mb-2">If clearing fails:</h3>
        <ol className="list-decimal list-inside space-y-1">
          <li>
            Go to <code>chrome://inspect/#workers</code>
          </li>
          <li>Terminate all SharedWorkers for localhost:3000</li>
          <li>Come back and try again</li>
        </ol>
      </div>
    </div>
  );
}
