# Remy Development & Deployment Makefile
# ========================================
#
# This Makefile provides commands for running Remy in different environments:
# - Development: Local environment for coding/testing
# - Production: Deployment on a server/VM with Tailscale access
#
# Run `make help` to see all available commands.

#------------------------------------------------------------------------------
# Port Configuration
#------------------------------------------------------------------------------
# App port (TanStack Start - serves UI + API)
APP_PORT ?= 3000

# Zero Cache port (real-time sync for browser clients)
ZERO_PORT ?= 4848

#------------------------------------------------------------------------------
# Tailscale Configuration
#------------------------------------------------------------------------------
# macOS: Uses the Tailscale app binary
TAILSCALE_MAC := /Applications/Tailscale.app/Contents/MacOS/Tailscale

# Linux: Uses tailscale CLI, optionally with a custom socket
# Set TS_SOCKET for non-standard socket paths (e.g., containers, VMs)
# Example: TS_SOCKET=/tmp/tailscale/tailscaled.sock make ts-up
TS_SOCKET ?=
TS_SOCKET_ARG := $(if $(TS_SOCKET),--socket=$(TS_SOCKET),)
TAILSCALE_LINUX := tailscale $(TS_SOCKET_ARG)

# Auto-detect which tailscale to use
TAILSCALE_CMD = $(shell if [ -x "$(TAILSCALE_MAC)" ]; then echo "$(TAILSCALE_MAC)"; elif command -v tailscale >/dev/null 2>&1; then echo "$(TAILSCALE_LINUX)"; fi)

# Get hostname from whichever tailscale is available
TS_HOSTNAME = $(shell $(TAILSCALE_CMD) status --json 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['Self']['DNSName'].rstrip('.'))" 2>/dev/null)

#------------------------------------------------------------------------------
# Data Directories
#------------------------------------------------------------------------------
PROD_DATA_DIR ?= .data
DEV_DATA_DIR  ?= .data-dev

#------------------------------------------------------------------------------
# Worker Configuration
#------------------------------------------------------------------------------
WORKER_SECRET ?= change-me-in-production

.PHONY: help dev prod prod-all worker-remote \
        status health logs ps stop clean \
        restart restart-prod \
        ts-up ts-down ts-status ts-info \
        install build typecheck test validate

#==============================================================================
# HELP
#==============================================================================
help:
	@echo ""
	@echo "Remy - AI Agent"
	@echo "==============="
	@echo ""
	@echo "QUICK START"
	@echo "-----------"
	@echo "  make install        Install dependencies"
	@echo "  make dev            Start dev server (:$(APP_PORT))"
	@echo ""
	@echo "DEVELOPMENT (localhost)"
	@echo "------------------------"
	@echo "  make dev            Start app + worker (:$(APP_PORT))"
	@echo ""
	@echo "PRODUCTION (server deployment)"
	@echo "------------------------------"
	@echo "  make prod           Start app + worker (foreground)"
	@echo "  make prod-all       Start in background"
	@echo ""
	@echo "REMOTE WORKER (connect local machine to remote app)"
	@echo "----------------------------------------------------"
	@echo "  make worker-remote  Connect worker to production app"
	@echo ""
	@echo "SERVICE MANAGEMENT"
	@echo "------------------"
	@echo "  make status         Show status of all services"
	@echo "  make health         Check health endpoints"
	@echo "  make ps             Show running Remy processes"
	@echo "  make logs           Tail all log files"
	@echo "  make stop           Stop all Remy services"
	@echo "  make restart        Restart dev stack"
	@echo "  make restart-prod   Restart production services"
	@echo "  make clean          Stop services and clean temp files"
	@echo ""
	@echo "TAILSCALE (remote access via HTTPS)"
	@echo "------------------------------------"
	@echo "  make ts-up          Expose app + zero-cache via Tailscale"
	@echo "  make ts-down        Stop Tailscale exposure"
	@echo "  make ts-status      Show Tailscale serve status"
	@echo "  make ts-info        Show Tailscale URLs and required env vars"
	@echo ""
	@echo "  For custom socket (Linux VMs/containers):"
	@echo "    TS_SOCKET=/tmp/tailscale/tailscaled.sock make ts-up"
	@echo ""
	@echo "BUILD & TEST"
	@echo "------------"
	@echo "  make build          Build all packages"
	@echo "  make typecheck      Run TypeScript type checking"
	@echo "  make test           Run tests"
	@echo "  make validate       Run all checks (lint + typecheck)"
	@echo ""
	@echo "CONFIGURATION"
	@echo "-------------"
	@echo "  App:         http://localhost:$(APP_PORT)"
	@echo "  Zero Cache:  http://localhost:$(ZERO_PORT)"
	@echo ""
	@echo "  Override ports with environment variables:"
	@echo "    APP_PORT=8080 make dev"
	@echo ""

#==============================================================================
# DEVELOPMENT
#==============================================================================
dev:
	@echo "Starting Remy in DEVELOPMENT mode..."
	@echo "  App:        http://localhost:$(APP_PORT)"
	@echo "  Zero Cache: http://localhost:$(ZERO_PORT)"
	@echo ""
	bun run dev

#==============================================================================
# PRODUCTION
#==============================================================================
prod:
	@echo "Starting Remy in PRODUCTION mode..."
	@echo "  App: http://0.0.0.0:$(APP_PORT)"
	@echo ""
	bun run dev

prod-all:
	@echo "Starting full PRODUCTION stack..."
	@mkdir -p logs
	@echo "Starting app in background..."
	@nohup $(MAKE) prod > logs/prod-app.log 2>&1 & echo $$! > .pid-prod-app
	@sleep 2
	@echo ""
	@echo "Production stack started!"
	@echo "  App: http://0.0.0.0:$(APP_PORT)"
	@echo ""
	@echo "Run 'make logs' to see output"
	@echo "Run 'make stop' to stop all services"
	@echo "Run 'make ts-up' to expose via Tailscale"

#==============================================================================
# REMOTE WORKER
#==============================================================================
worker-remote:
	@if [ -z "$(REMY_HUB_URL)" ]; then \
		if [ -n "$(TS_HOSTNAME)" ]; then \
			echo "Connecting to: https://$(TS_HOSTNAME):$(APP_PORT)"; \
			REMY_HUB_URL=https://$(TS_HOSTNAME):$(APP_PORT) \
			REMY_WORKER_ID=$${REMY_WORKER_ID:-remote-worker-$$(hostname -s)} \
			REMY_WORKER_SECRET=$(WORKER_SECRET) \
			bun packages/cli/src/index.ts worker; \
		else \
			echo "Error: REMY_HUB_URL not set and Tailscale not available"; \
			echo ""; \
			echo "Set REMY_HUB_URL to your production app:"; \
			echo "  REMY_HUB_URL=https://your-server.ts.net:$(APP_PORT) make worker-remote"; \
			exit 1; \
		fi; \
	else \
		echo "Connecting to: $(REMY_HUB_URL)"; \
		REMY_WORKER_ID=$${REMY_WORKER_ID:-remote-worker-$$(hostname -s)} \
		REMY_WORKER_SECRET=$(WORKER_SECRET) \
		bun packages/cli/src/index.ts worker; \
	fi

#==============================================================================
# SERVICE MANAGEMENT
#==============================================================================
status:
	@echo ""
	@echo "Remy Service Status"
	@echo "==================="
	@echo ""
	@echo "PROCESSES:"
	@ps aux | grep -E "(bun.*dev|bun.*vite|bun.*worker)" | grep -v grep | \
		awk '{printf "  %-8s %s %s\n", $$2, $$11, $$12}' || echo "  No Remy processes found"
	@echo ""
	@echo "PID FILES:"
	@for f in .pid-*; do \
		if [ -f "$$f" ]; then \
			pid=$$(cat "$$f"); \
			name=$$(echo "$$f" | sed 's/\.pid-//'); \
			if ps -p "$$pid" > /dev/null 2>&1; then \
				echo "  $$name: running (PID $$pid)"; \
			else \
				echo "  $$name: stopped (stale PID file)"; \
			fi; \
		fi; \
	done 2>/dev/null || echo "  No PID files found"
	@echo ""
	@echo "PORTS:"
	@lsof -i :$(APP_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "  App        :$(APP_PORT) - " $$1 " (PID " $$2 ")"}' || echo "  App        :$(APP_PORT) - not listening"
	@lsof -i :$(ZERO_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "  Zero Cache :$(ZERO_PORT) - " $$1 " (PID " $$2 ")"}' || echo "  Zero Cache :$(ZERO_PORT) - not listening"
	@echo ""
	@echo "DOCKER:"
	@docker ps --filter "name=remy-zero-cache" --format "  Zero Cache: {{.Status}} ({{.Ports}})" 2>/dev/null || echo "  Docker not available"
	@echo ""

health:
	@echo ""
	@echo "Health Checks"
	@echo "============="
	@echo ""
	@echo "App (:$(APP_PORT)):"
	@curl -s -m 2 http://localhost:$(APP_PORT)/ 2>/dev/null && echo " OK" || echo "  Not responding"
	@echo ""
	@echo "Zero Cache (:$(ZERO_PORT)):"
	@curl -s -m 2 http://localhost:$(ZERO_PORT)/ 2>/dev/null && echo " OK" || echo "  Not responding"
	@echo ""
	@if [ -n "$(TS_HOSTNAME)" ]; then \
		echo "App (Tailscale):"; \
		curl -s -m 2 https://$(TS_HOSTNAME):$(APP_PORT)/ 2>/dev/null && echo " OK" || echo "  Not responding"; \
		echo ""; \
		echo "Zero Cache (Tailscale):"; \
		curl -s -m 2 https://$(TS_HOSTNAME):$(ZERO_PORT)/ 2>/dev/null && echo " OK" || echo "  Not responding"; \
		echo ""; \
	fi

ps:
	@echo ""
	@echo "Remy Processes"
	@echo "=============="
	@ps aux | head -1
	@ps aux | grep -E "(bun.*remy|bun.*dev|bun.*vite|bun.*worker)" | grep -v grep || echo "No Remy processes running"
	@echo ""

logs:
	@if [ -d logs ] && [ "$$(ls -A logs 2>/dev/null)" ]; then \
		echo "Tailing all logs (Ctrl+C to stop)..."; \
		echo ""; \
		tail -f logs/*.log; \
	else \
		echo "No log files found in logs/"; \
		echo "Logs are created when running 'make prod-all'"; \
	fi

stop:
	@echo "Stopping Remy services..."
	@for f in .pid-*; do \
		if [ -f "$$f" ]; then \
			pid=$$(cat "$$f"); \
			name=$$(echo "$$f" | sed 's/\.pid-//'); \
			if ps -p "$$pid" > /dev/null 2>&1; then \
				echo "  Stopping $$name (PID $$pid)..."; \
				kill "$$pid" 2>/dev/null || true; \
			fi; \
			rm -f "$$f"; \
		fi; \
	done 2>/dev/null || true
	@echo ""
	@echo "Checking for orphaned processes..."
	@pkill -f "bun.*scripts/dev" 2>/dev/null && echo "  Stopped dev process" || true
	@pkill -f "bun.*packages/app" 2>/dev/null && echo "  Stopped app process" || true
	@echo "Done."

restart: stop
	@echo ""
	@sleep 1
	@$(MAKE) dev

restart-prod: stop
	@echo ""
	@sleep 1
	@$(MAKE) prod-all

clean: stop ts-down
	@echo "Cleaning up..."
	@rm -rf logs .pid-*
	@echo "Done."
	@echo ""
	@echo "Note: Data directories preserved:"
	@echo "  Production: $(PROD_DATA_DIR)/"
	@echo "  Development: $(DEV_DATA_DIR)/"
	@echo ""
	@echo "To remove data, run:"
	@echo "  rm -rf $(PROD_DATA_DIR) $(DEV_DATA_DIR)"

#==============================================================================
# TAILSCALE
#==============================================================================
ts-up:
	@echo "Starting Tailscale HTTPS serves..."
	@if [ -z "$(TAILSCALE_CMD)" ]; then \
		echo "Error: Tailscale not found"; \
		echo ""; \
		echo "On Linux with custom socket, set TS_SOCKET:"; \
		echo "  TS_SOCKET=/tmp/tailscale/tailscaled.sock make ts-up"; \
		exit 1; \
	fi
	$(TAILSCALE_CMD) serve --bg --https=$(APP_PORT) http://localhost:$(APP_PORT)
	$(TAILSCALE_CMD) serve --bg --https=$(ZERO_PORT) http://localhost:$(ZERO_PORT)
	@echo ""
	@$(MAKE) --no-print-directory ts-info

ts-down:
	@echo "Stopping Tailscale serves..."
	@if [ -n "$(TAILSCALE_CMD)" ]; then \
		$(TAILSCALE_CMD) serve reset 2>/dev/null || true; \
	fi
	@echo "Done."

ts-status:
	@if [ -n "$(TAILSCALE_CMD)" ]; then \
		$(TAILSCALE_CMD) serve status; \
	else \
		echo "Tailscale not found"; \
		echo "On Linux with custom socket, set TS_SOCKET:"; \
		echo "  TS_SOCKET=/tmp/tailscale/tailscaled.sock make ts-status"; \
	fi

ts-info:
	@echo ""
	@echo "Tailscale Connection Info"
	@echo "========================="
	@if [ -z "$(TS_HOSTNAME)" ]; then \
		echo "Error: Tailscale not running or not logged in"; \
		echo ""; \
		echo "On Linux with custom socket, set TS_SOCKET:"; \
		echo "  TS_SOCKET=/tmp/tailscale/tailscaled.sock make ts-info"; \
		exit 1; \
	fi
	@echo ""
	@echo "Hostname: $(TS_HOSTNAME)"
	@echo ""
	@echo "URLs:"
	@echo "  App:        https://$(TS_HOSTNAME):$(APP_PORT)/"
	@echo "  Zero Cache: https://$(TS_HOSTNAME):$(ZERO_PORT)/"
	@echo ""
	@echo "REQUIRED ENV VARS for Tailscale access:"
	@echo "----------------------------------------"
	@echo "Set these in .env before starting the app:"
	@echo ""
	@echo "  # Browser connects to Zero Cache over Tailscale"
	@echo "  VITE_ZERO_CACHE_URL=https://$(TS_HOSTNAME):$(ZERO_PORT)"
	@echo ""
	@echo "  # Zero Cache calls back to app API over Tailscale"
	@echo "  # (only needed if zero-cache runs on a different host)"
	@echo "  # ZERO_QUERY_URL=https://$(TS_HOSTNAME):$(APP_PORT)/api/zero/query"
	@echo "  # ZERO_MUTATE_URL=https://$(TS_HOSTNAME):$(APP_PORT)/api/zero/mutate"
	@echo ""
	@echo "Remote Worker:"
	@echo "  REMY_HUB_URL=https://$(TS_HOSTNAME):$(APP_PORT)"
	@echo "  REMY_WORKER_ID=my-remote-worker"
	@echo "  REMY_WORKER_SECRET=$(WORKER_SECRET)"
	@echo ""

#==============================================================================
# BUILD & TEST
#==============================================================================
install:
	bun install

build:
	bun run build

typecheck:
	bun run typecheck

test:
	bun test

validate:
	bun run validate
