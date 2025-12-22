/**
 * Test streaming functionality
 */

import { StreamManager } from "./src/streams/index.js";

// Helper to consume a ReadableStream
async function consumeStream(
  stream: ReadableStream<Uint8Array>,
): Promise<string[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const events: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const text = decoder.decode(value);
      events.push(text);
    }
  } finally {
    reader.releaseLock();
  }

  return events;
}

// Helper to create a mock async iterable
async function* mockStreamIterator() {
  yield {
    type: "content_block_delta",
    delta: { type: "text_delta", text: "Hello" },
  };
  yield {
    type: "content_block_delta",
    delta: { type: "text_delta", text: " " },
  };
  yield {
    type: "content_block_delta",
    delta: { type: "text_delta", text: "world" },
  };
}

async function testStreamToClients() {
  console.log("Testing streamToClients...");

  const manager = new StreamManager();
  const clientId = "test-client-1";
  const threadId = "test-thread-1";

  // Subscribe client
  const stream = manager.subscribe("client", clientId);

  // Consume stream in background
  const streamPromise = consumeStream(stream);

  // Wait a bit for subscription to be ready
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Stream some content
  const mockStream = mockStreamIterator();
  await manager.streamToClients(clientId, threadId, mockStream);

  // Unsubscribe to close the stream
  manager.unsubscribe("client", clientId);

  // Get all events
  const events = await streamPromise;

  console.log(`Received ${events.length} events`);

  // Look for streaming events
  const eventText = events.join("");
  const hasStart = eventText.includes("assistant.streaming.start");
  const hasDelta = eventText.includes("assistant.streaming.delta");
  const hasEnd = eventText.includes("assistant.streaming.end");

  console.log("✓ Start event:", hasStart);
  console.log("✓ Delta events:", hasDelta);
  console.log("✓ End event:", hasEnd);

  if (hasStart && hasDelta && hasEnd) {
    console.log("✅ streamToClients test passed!");
  } else {
    console.log("❌ streamToClients test failed!");
  }
}

async function testStreamToolProgress() {
  console.log("\nTesting streamToolProgress...");

  const manager = new StreamManager();
  const clientId = "test-client-2";
  const callId = "test-call-1";

  // Subscribe client
  const stream = manager.subscribe("client", clientId);

  // Consume stream in background
  const streamPromise = consumeStream(stream);

  // Wait a bit for subscription to be ready
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Send some progress updates
  manager.streamToolProgress(clientId, callId, 25, "Starting...");
  manager.streamToolProgress(clientId, callId, 50, "Halfway...");
  manager.streamToolProgress(clientId, callId, 100, "Complete!");

  // Unsubscribe to close the stream
  manager.unsubscribe("client", clientId);

  // Get all events
  const events = await streamPromise;

  console.log(`Received ${events.length} events`);

  // Look for progress events
  const eventText = events.join("");
  const hasProgress = eventText.includes("tool.progress");
  const hasCallId = eventText.includes(callId);

  console.log("✓ Progress events:", hasProgress);
  console.log("✓ Call ID present:", hasCallId);

  if (hasProgress && hasCallId) {
    console.log("✅ streamToolProgress test passed!");
  } else {
    console.log("❌ streamToolProgress test failed!");
  }
}

async function testClientDisconnectCleanup() {
  console.log("\nTesting client disconnect cleanup...");

  const manager = new StreamManager();
  const clientId = "test-client-3";
  const threadId = "test-thread-3";

  // Subscribe client
  const stream = manager.subscribe("client", clientId);
  const reader = stream.getReader();

  // Wait a bit for subscription to be ready
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Start streaming
  const streamPromise = (async () => {
    const mockStream = (async function* () {
      for (let i = 0; i < 100; i++) {
        yield {
          type: "content_block_delta",
          delta: { type: "text_delta", text: `chunk${i} ` },
        };
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    })();

    await manager.streamToClients(clientId, threadId, mockStream);
  })();

  // Disconnect client after a short delay
  setTimeout(() => {
    console.log("Disconnecting client...");
    reader.cancel();
  }, 150);

  try {
    await streamPromise;
    console.log("✅ Stream completed without error after disconnect");
  } catch (error) {
    console.log("❌ Stream threw error:", error);
  }
}

// Run tests
(async () => {
  try {
    await testStreamToClients();
    await testStreamToolProgress();
    await testClientDisconnectCleanup();
    console.log("\n✅ All streaming tests completed!");
  } catch (error) {
    console.error("❌ Test failed:", error);
    process.exit(1);
  }
})();
