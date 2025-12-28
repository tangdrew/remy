# Observability Setup

Remy includes distributed tracing support using OpenTelemetry. This guide explains how to visualize traces locally using Grafana's LGTM stack (Loki, Grafana, Tempo, Mimir/Prometheus).

## Quick Start

### 1. Start the Observability Stack

Run the Grafana OTEL-LGTM Docker image. Note: This uses port 3000 for Grafana, so we'll map it to 3001 to avoid conflicts with the hub:

```bash
bun run observability:start
```

Or manually:

```bash
docker run -d --name remy-observability \
  -p 4320:3000 \
  -p 4317:4317 \
  -p 4318:4318 \
  docker.io/grafana/otel-lgtm
```

This starts:
- **Grafana** on http://localhost:4320 (visualization)
- **Tempo** for trace storage
- **OTLP endpoint** on ports 4317 (gRPC) and 4318 (HTTP)

### 2. Start Remy with Tracing Enabled

Set the environment variables to enable OTLP export:

```bash
# Start the hub with OTLP tracing
OTEL_EXPORTER=otlp bun run packages/cli/src/commands/dev.ts

# Or set explicitly:
OTEL_EXPORTER=otlp \
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318/v1/traces \
bun run packages/cli/src/commands/dev.ts
```

### 3. View Traces in Grafana

1. Open http://localhost:4320 in your browser
2. Go to **Explore** (compass icon in left sidebar)
3. Select **Tempo** as the data source
4. Choose **Search** query type to see all traces
5. Click on a Trace ID to see the waterfall diagram

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `OTEL_EXPORTER` | Exporter type: `memory`, `console`, or `otlp` | `memory` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OTLP HTTP endpoint URL | `http://localhost:4318/v1/traces` |

### Exporter Types

- **memory**: In-memory only, for testing. Access via `getFinishedSpans()`
- **console**: Print spans to stdout (useful for debugging)
- **otlp**: Export to OTLP-compatible backend (Grafana, Jaeger, etc.)

## What Gets Traced

The following operations are instrumented with spans:

### Hub
- `hub.worker.event.*` - Worker events (register, heartbeat, tool.result)
- `hub.client.command.*` - Client commands (message.send, etc.)
- `hub.agent.conversation` - AI agent conversation execution
- `hub.tool.route.*` - Tool routing to workers

### Worker
- `worker.tool.execute.*` - Tool execution

## Trace Propagation

Traces are propagated between hub and worker using W3C Trace Context headers (`traceparent`, `tracestate`). This enables end-to-end visibility of requests:

```
Client Command → Hub Agent → Tool Route → Worker Execution → Tool Result
```

## Stopping the Stack

```bash
docker stop remy-observability
docker rm remy-observability
```

## Troubleshooting

### No traces appearing?

1. Check that `OTEL_EXPORTER=otlp` is set
2. Verify the Docker container is running: `docker ps`
3. Check hub/worker logs for `[tracing] Initialized with otlp exporter`

### Port conflicts?

The default Grafana port (3000) conflicts with the hub. We map Grafana to 4320 instead (next to the OTLP ports 4317/4318). If you need different ports:

```bash
docker run -d --name remy-observability \
  -p 4321:3000 \  # Grafana on 4321
  -p 4317:4317 \
  -p 4318:4318 \
  docker.io/grafana/otel-lgtm
```
