/**
 * Test Command - Send test messages to running dev server
 *
 * Provides commands for testing the hub:
 * - test send <message>: Send a message and watch for response
 * - test thread: Create a new thread
 * - test list: List all threads
 */

import { Command } from "commander";
import { EventSource as EventSourcePolyfill } from "eventsource";

// Use polyfill for Node/Bun environments
const EventSourceImpl =
  typeof globalThis.EventSource !== "undefined"
    ? globalThis.EventSource
    : EventSourcePolyfill;

interface TestOptions {
  hubUrl: string;
  clientId: string;
  timeout: string;
  verbose: boolean;
}

/**
 * Send a command to the hub
 */
async function sendCommand(
  hubUrl: string,
  clientId: string,
  command: Record<string, unknown>,
): Promise<{ success: boolean; error?: string }> {
  const url = `${hubUrl}/clients/${clientId}/commands`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer test-secret",
    },
    body: JSON.stringify(command),
  });

  if (!response.ok) {
    const text = await response.text();
    return { success: false, error: `${response.status}: ${text}` };
  }

  return response.json();
}

/**
 * Create SSE connection and collect events
 */
function createEventStream(
  hubUrl: string,
  clientId: string,
  timeoutMs: number,
  verbose: boolean,
): Promise<Array<{ type: string; data: unknown }>> {
  return new Promise((resolve, reject) => {
    const events: Array<{ type: string; data: unknown }> = [];
    const url = new URL(`${hubUrl}/clients/${clientId}/events`);
    url.searchParams.set("auth", "test-secret");

    console.log(`[SSE] Connecting to ${url.toString()}`);

    const eventSource = new EventSourceImpl(url.toString()) as EventSource;

    const cleanup = () => {
      eventSource.close();
    };

    const timeout = setTimeout(() => {
      console.log(`[SSE] Timeout after ${timeoutMs}ms`);
      cleanup();
      resolve(events);
    }, timeoutMs);

    eventSource.onopen = () => {
      console.log("[SSE] Connected");
    };

    eventSource.onerror = (error) => {
      console.error("[SSE] Error:", error);
      clearTimeout(timeout);
      cleanup();
      reject(new Error("SSE connection error"));
    };

    // Listen for all event types
    const eventTypes = [
      "connected",
      "ping",
      "message",
      "tool.calling",
      "tool.result",
      "approval.requested",
      "thread.created",
      "thread.completed",
      "worker.status",
      "error",
      "assistant.streaming.start",
      "assistant.streaming.delta",
      "assistant.streaming.end",
    ];

    for (const eventType of eventTypes) {
      eventSource.addEventListener(eventType, ((event: MessageEvent) => {
        try {
          const data = JSON.parse(event.data);
          events.push({ type: eventType, data });

          if (verbose) {
            console.log(
              `[SSE] Event: ${eventType}`,
              JSON.stringify(data, null, 2),
            );
          } else {
            console.log(`[SSE] Event: ${eventType}`);
          }

          // End on thread.completed or error
          if (eventType === "thread.completed" || eventType === "error") {
            console.log("[SSE] Received terminal event, closing connection");
            clearTimeout(timeout);
            cleanup();
            resolve(events);
          }
        } catch (err) {
          console.error(`[SSE] Failed to parse ${eventType} event:`, err);
        }
      }) as EventListener);
    }

    // Generic message handler
    eventSource.onmessage = (event) => {
      if (verbose) {
        console.log("[SSE] Generic message:", event.data);
      }
    };
  });
}

/**
 * Send a message and wait for response
 */
async function testSend(message: string, options: TestOptions): Promise<void> {
  const { hubUrl, clientId, timeout, verbose } = options;
  const timeoutMs = parseInt(timeout, 10) * 1000;

  console.log("\n=== Remy Test: Send Message ===");
  console.log(`Hub URL: ${hubUrl}`);
  console.log(`Client ID: ${clientId}`);
  console.log(`Message: "${message}"`);
  console.log(`Timeout: ${timeout}s`);
  console.log("");

  // Start SSE connection first
  const eventPromise = createEventStream(hubUrl, clientId, timeoutMs, verbose);

  // Wait a bit for connection to establish
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Send the message
  console.log("[CMD] Sending message.send command...");
  const result = await sendCommand(hubUrl, clientId, {
    type: "message.send",
    content: message,
  });

  if (!result.success) {
    console.error("[CMD] Failed to send command:", result.error);
    return;
  }

  console.log("[CMD] Command sent successfully");

  // Wait for events
  console.log("[SSE] Waiting for events...\n");
  const events = await eventPromise;

  // Summary
  console.log("\n=== Summary ===");
  console.log(`Total events received: ${events.length}`);

  const threadCreated = events.find((e) => e.type === "thread.created");
  if (threadCreated) {
    console.log(`Thread created: ${(threadCreated.data as any)?.thread?.id}`);
  }

  const messages = events.filter((e) => e.type === "message");
  console.log(`Messages received: ${messages.length}`);

  for (const msg of messages) {
    const data = msg.data as any;
    const role = data?.message?.role || "unknown";
    const content = data?.message?.content || "";
    const preview =
      content.length > 100 ? content.substring(0, 100) + "..." : content;
    console.log(`  - [${role}]: ${preview}`);
  }

  const completed = events.find((e) => e.type === "thread.completed");
  if (completed) {
    console.log("Thread completed: yes");
  } else {
    console.log("Thread completed: no (timed out)");
  }

  const errors = events.filter((e) => e.type === "error");
  if (errors.length > 0) {
    console.log(`Errors: ${errors.length}`);
    for (const err of errors) {
      console.log(`  - ${JSON.stringify(err.data)}`);
    }
  }
}

/**
 * Create a new thread
 */
async function testThread(options: TestOptions): Promise<void> {
  const { hubUrl, clientId, verbose } = options;

  console.log("\n=== Remy Test: Create Thread ===");
  console.log(`Hub URL: ${hubUrl}`);
  console.log(`Client ID: ${clientId}`);
  console.log("");

  // Start SSE connection
  const eventPromise = createEventStream(hubUrl, clientId, 5000, verbose);

  // Wait for connection
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Send empty message to just create thread
  console.log("[CMD] Sending message.send command (empty content)...");
  const result = await sendCommand(hubUrl, clientId, {
    type: "message.send",
    content: "",
  });

  if (!result.success) {
    console.error("[CMD] Failed to send command:", result.error);
    return;
  }

  console.log("[CMD] Command sent successfully");

  const events = await eventPromise;
  const threadCreated = events.find((e) => e.type === "thread.created");

  if (threadCreated) {
    const thread = (threadCreated.data as any)?.thread;
    console.log("\n=== Thread Created ===");
    console.log(`ID: ${thread?.id}`);
    console.log(`Status: ${thread?.status}`);
    console.log(`Created: ${thread?.createdAt}`);
  } else {
    console.log("\nNo thread created event received");
  }
}

/**
 * List all threads
 */
async function testList(options: TestOptions): Promise<void> {
  const { hubUrl, clientId } = options;

  console.log("\n=== Remy Test: List Threads ===");
  console.log(`Hub URL: ${hubUrl}`);
  console.log(`Client ID: ${clientId}`);
  console.log("");

  const url = `${hubUrl}/clients/${clientId}/threads`;
  const response = await fetch(url, {
    headers: {
      Authorization: "Bearer test-secret",
    },
  });

  if (!response.ok) {
    console.error(
      `Failed to fetch threads: ${response.status} ${response.statusText}`,
    );
    return;
  }

  const data = (await response.json()) as {
    threads: Array<Record<string, unknown>>;
  };

  console.log(`Found ${data.threads.length} thread(s):\n`);

  for (const thread of data.threads) {
    console.log(`  ID: ${thread.id}`);
    console.log(`  Status: ${thread.status}`);
    console.log(`  Created: ${thread.createdAt}`);
    console.log("");
  }
}

/**
 * Health check
 */
async function testHealth(options: TestOptions): Promise<void> {
  const { hubUrl } = options;

  console.log("\n=== Remy Test: Health Check ===");
  console.log(`Hub URL: ${hubUrl}`);
  console.log("");

  try {
    const response = await fetch(`${hubUrl}/health`);
    const data = await response.json();

    console.log("Status:", response.ok ? "OK" : "ERROR");
    console.log("Response:", JSON.stringify(data, null, 2));
  } catch (error) {
    console.error("Failed to connect:", error);
  }
}

/**
 * Test command definition
 */
export const testCommand = new Command("test")
  .description("Test commands for debugging the running dev server")
  .option("--hub-url <url>", "Hub server URL", "http://localhost:3000")
  .option("--client-id <id>", "Client ID to use", "test-client")
  .option("-t, --timeout <seconds>", "Timeout for waiting for responses", "30")
  .option("-v, --verbose", "Show full event payloads", false);

testCommand
  .command("send <message>")
  .description("Send a message and wait for assistant response")
  .action(async (message: string) => {
    const options = testCommand.opts() as TestOptions;
    await testSend(message, options);
  });

testCommand
  .command("thread")
  .description("Create a new empty thread")
  .action(async () => {
    const options = testCommand.opts() as TestOptions;
    await testThread(options);
  });

testCommand
  .command("list")
  .description("List all threads for the test client")
  .action(async () => {
    const options = testCommand.opts() as TestOptions;
    await testList(options);
  });

testCommand
  .command("health")
  .description("Check hub health")
  .action(async () => {
    const options = testCommand.opts() as TestOptions;
    await testHealth(options);
  });
