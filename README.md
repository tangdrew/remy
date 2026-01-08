# Remy

Remy is an AI agent hub that coordinates AI assistants, manages conversations, and executes tools across distributed workers. It provides a central server (hub) that multiple workers and clients can connect to.

## Architecture

```
                                    ┌─────────────────┐
                                    │    Web Client   │
                                    │   (React App)   │
                                    └────────┬────────┘
                                             │
┌─────────────────┐                 ┌────────▼────────┐                ┌─────────────────┐
│  Remote Worker  │◄───────────────►│       Hub       │◄──────────────►│  Local Worker   │
│  (your laptop)  │      SSE        │   (SQLite DB)   │      SSE       │   (on server)   │
└─────────────────┘                 └────────┬────────┘                └─────────────────┘
                                             │
                                    ┌────────▼────────┐
                                    │  Stream Server  │
                                    │ (Durable Streams)│
                                    └─────────────────┘
```

**Components:**
- **Hub**: Central coordinator with REST API, SSE endpoints, and SQLite database
- **Stream Server**: Real-time state synchronization via Durable Streams
- **Worker**: Executes tools (file operations, shell commands, etc.)
- **Web Client**: React-based UI for conversations and management

## Quick Start

### Prerequisites

- [Bun](https://bun.sh/) (v1.0 or later)
- [Tailscale](https://tailscale.com/) (optional, for remote access)

### Installation

```bash
# Clone the repository
git clone https://github.com/your-org/remy.git
cd remy

# Install dependencies
make install
# or: bun install
```

### Start Development Environment

```bash
# Terminal 1: Start the hub, streams, and worker
make dev

# Terminal 2: Start the web UI
make dev-web
```

Then open http://localhost:7432 in your browser.

## Port Configuration

Remy uses different ports for development and production to allow both to run simultaneously:

| Environment | Hub | Streams | Web |
|-------------|-----|---------|-----|
| **Development** | 7430 | 7431 | 7432 |
| **Production** | 7420 | 7421 | 7422 |

Override ports with environment variables:
```bash
PROD_HUB_PORT=8080 make prod
DEV_WEB_PORT=8000 make dev-web
```

## Usage Guide

Run `make help` to see all available commands:

```
QUICK START
-----------
  make install        Install dependencies
  make dev-all        Start full dev stack (hub + web)

DEVELOPMENT (localhost, isolated database)
-------------------------------------------
  make dev            Start hub + streams + worker (:7430)
  make dev-web        Start web UI (:7432)
  make dev-all        Start both in background, show logs

PRODUCTION (server deployment)
------------------------------
  make prod           Start hub + streams + worker (:7420)
  make prod-web       Start web UI (:7422)
  make prod-all       Start both in background

REMOTE WORKER (connect local machine to remote hub)
----------------------------------------------------
  make worker-remote  Connect worker to production hub

SERVICE MANAGEMENT
------------------
  make status         Show status of all services
  make health         Check health endpoints
  make ps             Show running Remy processes
  make logs           Tail all log files
  make stop           Stop all Remy services
  make clean          Stop services and clean temp files
```

## Deployment Scenarios

### Scenario 1: Local Development Only

For coding and testing on your local machine:

```bash
# Start everything
make dev-all

# Or in separate terminals for live output:
make dev      # Terminal 1
make dev-web  # Terminal 2
```

Access at http://localhost:7432

### Scenario 2: Production Server (24/7)

Deploy Remy on a VM or server to run continuously:

```bash
# On your server
make prod-all

# Expose via Tailscale for secure remote access
make ts-up
make ts-info  # Shows URLs and config
```

### Scenario 3: Production + Local Development

Run production on a server while developing locally:

**On your server:**
```bash
make prod-all
make ts-up
```

**On your local machine:**
```bash
# Development (completely isolated)
make dev-all

# Access production web UI via Tailscale
# https://your-server.tailnet.ts.net:7422
```

### Scenario 4: Remote Worker

Connect a worker from your local machine to a remote hub. This lets you execute tools locally while the hub runs on a server:

**On your server:**
```bash
make prod-all
make ts-up
```

**On your local machine:**
```bash
# Option A: Use environment variable
REMY_HUB_URL=https://your-server.tailnet.ts.net:7420 make worker-remote

# Option B: Create config file
mkdir -p ~/.config/remy
cat > ~/.config/remy/worker.yaml << EOF
hubUrl: "https://your-server.tailnet.ts.net:7420"
workerId: "my-laptop"
workerSecret: "your-secure-secret"
EOF
make worker-remote
```

## Configuration

### Worker Configuration

Workers can be configured via environment variables or YAML file:

**Environment Variables:**
```bash
REMY_HUB_URL=https://your-hub:7420
REMY_WORKER_ID=my-worker
REMY_WORKER_SECRET=your-secret
```

**Config File (`~/.config/remy/worker.yaml`):**
```yaml
hubUrl: "https://your-hub.tailnet.ts.net:7420"
workerId: "my-worker"
workerSecret: "your-secret"
plugins:
  - package: "@remy/tools"
    enabled: true
```

### Web Client Configuration

The web client uses Vite's environment file loading. Files are loaded based on mode:

| File | When Loaded |
|------|-------------|
| `.env.development` | `make dev-web` (development mode) |
| `.env.production` | `make prod-web` (production mode) |
| `.env.local` | Always loaded, local overrides (gitignored) |

Default files are provided in `packages/web/`:

```bash
# Development (already configured)
# .env.development
VITE_HUB_URL=http://localhost:7430
VITE_ZERO_CACHE_URL=http://localhost:4848

# Production (already configured with fallbacks)
# .env.production  
VITE_HUB_URL=http://localhost:7420
VITE_ZERO_CACHE_URL=http://localhost:4848
```

For Tailscale production, create `packages/web/.env.production.local`:
```bash
VITE_HUB_URL=https://your-server.tailnet.ts.net:7420
```

Or let the Makefile auto-detect your Tailscale hostname (recommended):
```bash
make prod-web  # Auto-sets VITE_HUB_URL if Tailscale is detected
```

## Tailscale Integration

Remy integrates with [Tailscale](https://tailscale.com/) for secure remote access without port forwarding or public IPs.

### Setup

1. Install Tailscale on your server and devices
2. Start Remy: `make prod-all`
3. Expose via Tailscale: `make ts-up`
4. Get URLs: `make ts-info`

### Commands

```bash
make ts-up      # Expose production ports via Tailscale HTTPS
make ts-down    # Stop Tailscale exposure
make ts-status  # Show current Tailscale serve configuration
make ts-info    # Display URLs and worker configuration
```

### Custom Socket (Linux VMs/Containers)

If your Tailscale daemon uses a non-standard socket path (common in VMs and containers), set the `TS_SOCKET` variable:

```bash
# Set for a single command
TS_SOCKET=/tmp/tailscale/tailscaled.sock make ts-up

# Or export for the session
export TS_SOCKET=/tmp/tailscale/tailscaled.sock
make ts-up
make ts-info
```

## Service Management

### Check Status

```bash
# Overview of all services
make status

# Health check endpoints
make health

# Detailed process list
make ps
```

### View Logs

```bash
# When running with make dev-all or make prod-all
make logs
```

### Stop Services

```bash
# Stop all Remy processes
make stop

# Stop and clean up
make clean
```

## Data Storage

Data is stored in separate directories for each environment:

- **Production**: `.data/` (hub.db, streams/)
- **Development**: `.data-dev/` (hub.db, streams/)

This ensures development doesn't affect production data.

To reset data:
```bash
# Development only
rm -rf .data-dev

# Production only (be careful!)
rm -rf .data
```

## Troubleshooting

### Port Already in Use

```bash
# Check what's using a port
lsof -i :7420

# Stop all Remy processes
make stop
```

### Worker Can't Connect

1. Check hub is running: `make health`
2. Verify Tailscale: `make ts-status`
3. Check worker config: `cat ~/.config/remy/worker.yaml`
4. Test connectivity: `curl https://your-hub:7420/health`

### Services Not Starting

```bash
# Check for stale PID files
ls -la .pid-*

# Clean up and restart
make clean
make dev-all
```

## Development

### Project Structure

```
packages/
  cli/       # Command-line interface (dev, worker commands)
  core/      # Shared types, protocols, and schemas
  hub/       # Central server (API, database, SSE)
  web/       # React web application
  worker/    # Tool execution runtime
  tools/     # Built-in tools (filesystem, shell, etc.)
```

### Build & Test

```bash
make build      # Build all packages
make typecheck  # TypeScript type checking
make test       # Run tests
make validate   # All checks (lint + typecheck)
```

## License

MIT
