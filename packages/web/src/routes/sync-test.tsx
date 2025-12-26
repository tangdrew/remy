/**
 * Minimal Reproduction: LiveStore Sync Test
 *
 * This route provides a minimal reproduction to debug sync issues
 * between the web client and hub sync server.
 */

import { createFileRoute } from "@tanstack/react-router";
import { queryDb } from "@livestore/livestore";
import { useStore } from "@livestore/react";
import { useState, useEffect } from "react";

import { tables } from "../store/schema";
import { clientConfig } from "@/lib/config";

export const Route = createFileRoute("/sync-test")({
  component: SyncTestPage,
});

/**
 * Simple query for all threads
 */
const allThreadsQuery = queryDb(tables.threads.orderBy("updated_at", "desc"), {
  label: "sync-test-threads",
});

/**
 * Simple query for all messages
 */
const allMessagesQuery = queryDb(
  tables.messages.orderBy("created_at", "desc"),
  {
    label: "sync-test-messages",
  },
);

/**
 * Simple query for all workers
 */
const allWorkersQuery = queryDb(tables.workers, {
  label: "sync-test-workers",
});

function SyncTestPage() {
  const { store } = useStore();

  // Use LiveStore queries
  const threads = store.useQuery(allThreadsQuery);
  const messages = store.useQuery(allMessagesQuery);
  const workers = store.useQuery(allWorkersQuery);

  // Hub sync status
  const [hubStatus, setHubStatus] = useState<{
    connected: boolean;
    eventCount?: number;
    headSeqNum?: number;
    error?: string;
    lastChecked?: Date;
  }>({ connected: false });

  // Fetch hub sync status on mount and every 5 seconds
  useEffect(() => {
    const checkHubSync = async () => {
      try {
        const res = await fetch(`${clientConfig.hubUrl}/sync/ping`);
        if (res.ok) {
          const data = await res.json();
          setHubStatus({
            connected: data.ok,
            eventCount: data.eventCount,
            headSeqNum: data.headSeqNum,
            lastChecked: new Date(),
          });
        } else {
          setHubStatus({
            connected: false,
            error: `HTTP ${res.status}`,
            lastChecked: new Date(),
          });
        }
      } catch (err) {
        setHubStatus({
          connected: false,
          error: err instanceof Error ? err.message : String(err),
          lastChecked: new Date(),
        });
      }
    };

    checkHubSync();
    const interval = setInterval(checkHubSync, 5000);
    return () => clearInterval(interval);
  }, []);

  // Manual pull from hub
  const [pullResult, setPullResult] = useState<{
    events?: unknown[];
    error?: string;
  }>({});

  const handleManualPull = async () => {
    try {
      const res = await fetch(`${clientConfig.hubUrl}/sync/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 10 }), // Get first 10 events
      });
      if (res.ok) {
        const data = await res.json();
        setPullResult({ events: data.events });
      } else {
        setPullResult({ error: `HTTP ${res.status}` });
      }
    } catch (err) {
      setPullResult({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold mb-2">LiveStore Sync Test</h1>
        <p className="text-muted-foreground">
          Minimal reproduction for debugging sync between web client and hub
        </p>
      </div>

      {/* Hub Connection Status */}
      <section className="border rounded-lg p-4">
        <h2 className="text-xl font-semibold mb-4">Hub Sync Server Status</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <span className="text-muted-foreground">Connected:</span>
            <span
              className={`ml-2 font-medium ${hubStatus.connected ? "text-green-500" : "text-red-500"}`}
            >
              {hubStatus.connected ? "YES" : "NO"}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">Hub URL:</span>
            <code className="ml-2 text-sm bg-muted px-1 rounded">
              {clientConfig.hubUrl}
            </code>
          </div>
          {hubStatus.eventCount !== undefined && (
            <div>
              <span className="text-muted-foreground">Event Count (Hub):</span>
              <span className="ml-2 font-bold">{hubStatus.eventCount}</span>
            </div>
          )}
          {hubStatus.headSeqNum !== undefined && (
            <div>
              <span className="text-muted-foreground">Head SeqNum (Hub):</span>
              <span className="ml-2 font-bold">{hubStatus.headSeqNum}</span>
            </div>
          )}
          {hubStatus.error && (
            <div className="col-span-2 text-red-500">
              Error: {hubStatus.error}
            </div>
          )}
          {hubStatus.lastChecked && (
            <div className="col-span-2 text-sm text-muted-foreground">
              Last checked: {hubStatus.lastChecked.toLocaleTimeString()}
            </div>
          )}
        </div>
      </section>

      {/* Client LiveStore Data */}
      <section className="border rounded-lg p-4">
        <h2 className="text-xl font-semibold mb-4">
          Client LiveStore Data (what the client sees)
        </h2>
        <div className="grid grid-cols-3 gap-4 mb-4">
          <div className="text-center p-4 bg-muted rounded-lg">
            <div className="text-3xl font-bold">{threads.length}</div>
            <div className="text-muted-foreground">Threads</div>
          </div>
          <div className="text-center p-4 bg-muted rounded-lg">
            <div className="text-3xl font-bold">{messages.length}</div>
            <div className="text-muted-foreground">Messages</div>
          </div>
          <div className="text-center p-4 bg-muted rounded-lg">
            <div className="text-3xl font-bold">{workers.length}</div>
            <div className="text-muted-foreground">Workers</div>
          </div>
        </div>

        {/* Thread details */}
        <details className="mt-4">
          <summary className="cursor-pointer font-medium">
            Thread Details ({threads.length})
          </summary>
          <pre className="mt-2 p-2 bg-muted rounded text-xs overflow-auto max-h-60">
            {JSON.stringify(threads, null, 2)}
          </pre>
        </details>

        {/* Message details */}
        <details className="mt-4">
          <summary className="cursor-pointer font-medium">
            Message Details ({messages.length})
          </summary>
          <pre className="mt-2 p-2 bg-muted rounded text-xs overflow-auto max-h-60">
            {JSON.stringify(messages, null, 2)}
          </pre>
        </details>

        {/* Worker details */}
        <details className="mt-4">
          <summary className="cursor-pointer font-medium">
            Worker Details ({workers.length})
          </summary>
          <pre className="mt-2 p-2 bg-muted rounded text-xs overflow-auto max-h-60">
            {JSON.stringify(workers, null, 2)}
          </pre>
        </details>
      </section>

      {/* Manual Pull Test */}
      <section className="border rounded-lg p-4">
        <h2 className="text-xl font-semibold mb-4">Manual Sync Pull Test</h2>
        <button
          type="button"
          onClick={handleManualPull}
          className="px-4 py-2 bg-primary text-primary-foreground rounded hover:opacity-90"
        >
          Pull Events from Hub
        </button>
        {pullResult.events && (
          <div className="mt-4">
            <div className="font-medium mb-2">
              Received {pullResult.events.length} events:
            </div>
            <pre className="p-2 bg-muted rounded text-xs overflow-auto max-h-60">
              {JSON.stringify(pullResult.events, null, 2)}
            </pre>
          </div>
        )}
        {pullResult.error && (
          <div className="mt-4 text-red-500">Error: {pullResult.error}</div>
        )}
      </section>

      {/* Debug Info */}
      <section className="border rounded-lg p-4">
        <h2 className="text-xl font-semibold mb-4">Debug Info</h2>
        <div className="space-y-2 text-sm">
          <div>
            <span className="text-muted-foreground">Store ID:</span>
            <code className="ml-2 bg-muted px-1 rounded">remy-web</code>
          </div>
          <div>
            <span className="text-muted-foreground">Client ID:</span>
            <code className="ml-2 bg-muted px-1 rounded">
              {clientConfig.clientId}
            </code>
          </div>
        </div>
      </section>
    </div>
  );
}
