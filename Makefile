# Remy Development & Deployment Makefile
# ========================================
#
# This Makefile provides commands for running Remy in different environments:
# - Development: Local isolated environment for coding/testing
# - Production: 24/7 deployment on a server/VM
# - Remote Worker: Connect a local worker to a remote hub
#
# Run `make help` to see all available commands.

#------------------------------------------------------------------------------
# Port Configuration
#------------------------------------------------------------------------------
# Production ports (for VM/server deployment)
PROD_HUB_PORT    ?= 7420
PROD_STREAM_PORT ?= 7421
PROD_WEB_PORT    ?= 7422

# Development ports (for local development, isolated from production)
DEV_HUB_PORT    ?= 7430
DEV_STREAM_PORT ?= 7431
DEV_WEB_PORT    ?= 7432

#------------------------------------------------------------------------------
# Tailscale Configuration
#------------------------------------------------------------------------------
TAILSCALE := /Applications/Tailscale.app/Contents/MacOS/Tailscale
TS_HOSTNAME = $(shell $(TAILSCALE) status --json 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['Self']['DNSName'].rstrip('.'))" 2>/dev/null)

# For Linux servers
TAILSCALE_LINUX := tailscale
TS_HOSTNAME_LINUX = $(shell $(TAILSCALE_LINUX) status --json 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['Self']['DNSName'].rstrip('.'))" 2>/dev/null)

#------------------------------------------------------------------------------
# Data Directories
#------------------------------------------------------------------------------
PROD_DATA_DIR ?= .data
DEV_DATA_DIR  ?= .data-dev

#------------------------------------------------------------------------------
# Worker Configuration
#------------------------------------------------------------------------------
WORKER_SECRET ?= change-me-in-production

.PHONY: help dev dev-web dev-all prod prod-web prod-all worker-remote \
        status health logs ps stop clean \
        ts-up ts-down ts-status ts-info \
        install build typecheck test validate

#==============================================================================
# HELP
#==============================================================================
help:
	@echo ""
	@echo "Remy - AI Agent Hub"
	@echo "==================="
	@echo ""
	@echo "QUICK START"
	@echo "-----------"
	@echo "  make install        Install dependencies"
	@echo "  make dev-all        Start full dev stack (hub + web)"
	@echo ""
	@echo "DEVELOPMENT (localhost, isolated database)"
	@echo "-------------------------------------------"
	@echo "  make dev            Start hub + streams + worker (:$(DEV_HUB_PORT))"
	@echo "  make dev-web        Start web UI (:$(DEV_WEB_PORT))"
	@echo "  make dev-all        Start both in background, show logs"
	@echo ""
	@echo "PRODUCTION (server deployment)"
	@echo "------------------------------"
	@echo "  make prod           Start hub + streams + worker (:$(PROD_HUB_PORT))"
	@echo "  make prod-web       Start web UI (:$(PROD_WEB_PORT))"
	@echo "  make prod-all       Start both in background"
	@echo ""
	@echo "REMOTE WORKER (connect local machine to remote hub)"
	@echo "----------------------------------------------------"
	@echo "  make worker-remote  Connect worker to production hub"
	@echo ""
	@echo "SERVICE MANAGEMENT"
	@echo "------------------"
	@echo "  make status         Show status of all services"
	@echo "  make health         Check health endpoints"
	@echo "  make ps             Show running Remy processes"
	@echo "  make logs           Tail all log files"
	@echo "  make stop           Stop all Remy services"
	@echo "  make clean          Stop services and clean temp files"
	@echo ""
	@echo "TAILSCALE (remote access via HTTPS)"
	@echo "------------------------------------"
	@echo "  make ts-up          Expose services via Tailscale"
	@echo "  make ts-down        Stop Tailscale exposure"
	@echo "  make ts-status      Show Tailscale serve status"
	@echo "  make ts-info        Show Tailscale URLs and config"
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
	@echo "  Production Hub:     http://localhost:$(PROD_HUB_PORT)"
	@echo "  Production Web:     http://localhost:$(PROD_WEB_PORT)"
	@echo "  Development Hub:    http://localhost:$(DEV_HUB_PORT)"
	@echo "  Development Web:    http://localhost:$(DEV_WEB_PORT)"
	@echo ""
	@echo "  Override ports with environment variables:"
	@echo "    PROD_HUB_PORT=8080 make prod"
	@echo "    DEV_WEB_PORT=8000 make dev-web"
	@echo ""

#==============================================================================
# DEVELOPMENT
#==============================================================================
dev:
	@echo "Starting Remy in DEVELOPMENT mode..."
	@echo "  Hub:     http://localhost:$(DEV_HUB_PORT)"
	@echo "  Streams: http://localhost:$(DEV_STREAM_PORT)"
	@echo "  Data:    $(DEV_DATA_DIR)/"
	@echo ""
	bun run dev --port $(DEV_HUB_PORT) --stream-port $(DEV_STREAM_PORT) --data-dir $(DEV_DATA_DIR)

dev-web:
	@echo "Starting Web UI in DEVELOPMENT mode..."
	@echo "  Web:     http://localhost:$(DEV_WEB_PORT)"
	@echo "  Hub:     http://localhost:$(DEV_HUB_PORT)"
	@echo ""
	cd packages/web && \
		VITE_HUB_URL=http://localhost:$(DEV_HUB_PORT) \
		VITE_STREAM_URL=http://localhost:$(DEV_STREAM_PORT)/v1/stream/state:default \
		bun vite dev --port $(DEV_WEB_PORT)

dev-all:
	@echo "Starting full DEVELOPMENT stack..."
	@mkdir -p logs
	@echo "Starting hub in background..."
	@nohup $(MAKE) dev > logs/dev-hub.log 2>&1 & echo $$! > .pid-dev-hub
	@sleep 2
	@echo "Starting web in background..."
	@nohup $(MAKE) dev-web > logs/dev-web.log 2>&1 & echo $$! > .pid-dev-web
	@sleep 1
	@echo ""
	@echo "Development stack started!"
	@echo "  Hub: http://localhost:$(DEV_HUB_PORT)"
	@echo "  Web: http://localhost:$(DEV_WEB_PORT)"
	@echo ""
	@echo "Run 'make logs' to see output"
	@echo "Run 'make stop' to stop all services"

#==============================================================================
# PRODUCTION
#==============================================================================
prod:
	@echo "Starting Remy in PRODUCTION mode..."
	@echo "  Hub:     http://0.0.0.0:$(PROD_HUB_PORT)"
	@echo "  Streams: http://0.0.0.0:$(PROD_STREAM_PORT)"
	@echo "  Data:    $(PROD_DATA_DIR)/"
	@echo ""
	bun run dev --port $(PROD_HUB_PORT) --stream-port $(PROD_STREAM_PORT) --data-dir $(PROD_DATA_DIR) --host 0.0.0.0

prod-web:
	@echo "Starting Web UI in PRODUCTION mode..."
	@echo "  Web: http://0.0.0.0:$(PROD_WEB_PORT)"
	@if [ -n "$(TS_HOSTNAME)" ]; then \
		echo "  Tailscale: https://$(TS_HOSTNAME):$(PROD_WEB_PORT)"; \
		cd packages/web && \
			VITE_HUB_URL=https://$(TS_HOSTNAME):$(PROD_HUB_PORT) \
			VITE_STREAM_URL=https://$(TS_HOSTNAME):$(PROD_STREAM_PORT)/v1/stream/state:default \
			VITE_DEVTOOLS=false \
			bun vite dev --port $(PROD_WEB_PORT) --host 0.0.0.0; \
	elif [ -n "$(TS_HOSTNAME_LINUX)" ]; then \
		echo "  Tailscale: https://$(TS_HOSTNAME_LINUX):$(PROD_WEB_PORT)"; \
		cd packages/web && \
			VITE_HUB_URL=https://$(TS_HOSTNAME_LINUX):$(PROD_HUB_PORT) \
			VITE_STREAM_URL=https://$(TS_HOSTNAME_LINUX):$(PROD_STREAM_PORT)/v1/stream/state:default \
			VITE_DEVTOOLS=false \
			bun vite dev --port $(PROD_WEB_PORT) --host 0.0.0.0; \
	else \
		echo "  (Tailscale not detected, using localhost)"; \
		cd packages/web && \
			VITE_HUB_URL=http://localhost:$(PROD_HUB_PORT) \
			VITE_STREAM_URL=http://localhost:$(PROD_STREAM_PORT)/v1/stream/state:default \
			VITE_DEVTOOLS=false \
			bun vite dev --port $(PROD_WEB_PORT) --host 0.0.0.0; \
	fi

prod-all:
	@echo "Starting full PRODUCTION stack..."
	@mkdir -p logs
	@echo "Starting hub in background..."
	@nohup $(MAKE) prod > logs/prod-hub.log 2>&1 & echo $$! > .pid-prod-hub
	@sleep 2
	@echo "Starting web in background..."
	@nohup $(MAKE) prod-web > logs/prod-web.log 2>&1 & echo $$! > .pid-prod-web
	@sleep 1
	@echo ""
	@echo "Production stack started!"
	@echo "  Hub: http://0.0.0.0:$(PROD_HUB_PORT)"
	@echo "  Web: http://0.0.0.0:$(PROD_WEB_PORT)"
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
			echo "Connecting to: https://$(TS_HOSTNAME):$(PROD_HUB_PORT)"; \
			REMY_HUB_URL=https://$(TS_HOSTNAME):$(PROD_HUB_PORT) \
			REMY_WORKER_ID=$${REMY_WORKER_ID:-remote-worker-$$(hostname -s)} \
			REMY_WORKER_SECRET=$(WORKER_SECRET) \
			bun packages/cli/src/index.ts worker; \
		else \
			echo "Error: REMY_HUB_URL not set and Tailscale not available"; \
			echo ""; \
			echo "Set REMY_HUB_URL to your production hub:"; \
			echo "  REMY_HUB_URL=https://your-server.ts.net:$(PROD_HUB_PORT) make worker-remote"; \
			echo ""; \
			echo "Or create ~/.config/remy/worker.yaml:"; \
			echo "  hubUrl: https://your-server.ts.net:$(PROD_HUB_PORT)"; \
			echo "  workerId: my-worker"; \
			echo "  workerSecret: your-secret"; \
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
	@echo "  Development:"
	@lsof -i :$(DEV_HUB_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "    Hub     :$(DEV_HUB_PORT) - " $$1 " (PID " $$2 ")"}' || echo "    Hub     :$(DEV_HUB_PORT) - not listening"
	@lsof -i :$(DEV_STREAM_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "    Streams :$(DEV_STREAM_PORT) - " $$1 " (PID " $$2 ")"}' || echo "    Streams :$(DEV_STREAM_PORT) - not listening"
	@lsof -i :$(DEV_WEB_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "    Web     :$(DEV_WEB_PORT) - " $$1 " (PID " $$2 ")"}' || echo "    Web     :$(DEV_WEB_PORT) - not listening"
	@echo "  Production:"
	@lsof -i :$(PROD_HUB_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "    Hub     :$(PROD_HUB_PORT) - " $$1 " (PID " $$2 ")"}' || echo "    Hub     :$(PROD_HUB_PORT) - not listening"
	@lsof -i :$(PROD_STREAM_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "    Streams :$(PROD_STREAM_PORT) - " $$1 " (PID " $$2 ")"}' || echo "    Streams :$(PROD_STREAM_PORT) - not listening"
	@lsof -i :$(PROD_WEB_PORT) -sTCP:LISTEN 2>/dev/null | grep -v COMMAND | awk '{print "    Web     :$(PROD_WEB_PORT) - " $$1 " (PID " $$2 ")"}' || echo "    Web     :$(PROD_WEB_PORT) - not listening"
	@echo ""

health:
	@echo ""
	@echo "Health Checks"
	@echo "============="
	@echo ""
	@echo "Development Hub (:$(DEV_HUB_PORT)):"
	@curl -s -m 2 http://localhost:$(DEV_HUB_PORT)/health 2>/dev/null && echo "" || echo "  Not responding"
	@echo ""
	@echo "Production Hub (:$(PROD_HUB_PORT)):"
	@curl -s -m 2 http://localhost:$(PROD_HUB_PORT)/health 2>/dev/null && echo "" || echo "  Not responding"
	@echo ""
	@if [ -n "$(TS_HOSTNAME)" ]; then \
		echo "Production Hub (Tailscale):"; \
		curl -s -m 2 https://$(TS_HOSTNAME):$(PROD_HUB_PORT)/health 2>/dev/null && echo "" || echo "  Not responding"; \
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
		echo "Logs are created when running 'make dev-all' or 'make prod-all'"; \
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
	@pkill -f "bun.*packages/cli.*dev" 2>/dev/null && echo "  Stopped hub process" || true
	@pkill -f "bun.*vite.*dev" 2>/dev/null && echo "  Stopped web process" || true
	@echo "Done."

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
	@if [ -x "$(TAILSCALE)" ]; then \
		$(TAILSCALE) serve --bg --https=$(PROD_HUB_PORT) http://localhost:$(PROD_HUB_PORT); \
		$(TAILSCALE) serve --bg --https=$(PROD_STREAM_PORT) http://localhost:$(PROD_STREAM_PORT); \
		$(TAILSCALE) serve --bg --https=$(PROD_WEB_PORT) http://localhost:$(PROD_WEB_PORT); \
	elif command -v tailscale >/dev/null 2>&1; then \
		tailscale serve --bg --https=$(PROD_HUB_PORT) http://localhost:$(PROD_HUB_PORT); \
		tailscale serve --bg --https=$(PROD_STREAM_PORT) http://localhost:$(PROD_STREAM_PORT); \
		tailscale serve --bg --https=$(PROD_WEB_PORT) http://localhost:$(PROD_WEB_PORT); \
	else \
		echo "Error: Tailscale not found"; \
		exit 1; \
	fi
	@echo ""
	@$(MAKE) --no-print-directory ts-info

ts-down:
	@echo "Stopping Tailscale serves..."
	@if [ -x "$(TAILSCALE)" ]; then \
		$(TAILSCALE) serve reset 2>/dev/null || true; \
	elif command -v tailscale >/dev/null 2>&1; then \
		tailscale serve reset 2>/dev/null || true; \
	fi
	@echo "Done."

ts-status:
	@if [ -x "$(TAILSCALE)" ]; then \
		$(TAILSCALE) serve status; \
	elif command -v tailscale >/dev/null 2>&1; then \
		tailscale serve status; \
	else \
		echo "Tailscale not found"; \
	fi

ts-info:
	@echo ""
	@echo "Tailscale Connection Info"
	@echo "========================="
	@hostname=""
	@if [ -n "$(TS_HOSTNAME)" ]; then \
		hostname="$(TS_HOSTNAME)"; \
	elif [ -n "$(TS_HOSTNAME_LINUX)" ]; then \
		hostname="$(TS_HOSTNAME_LINUX)"; \
	fi; \
	if [ -z "$$hostname" ]; then \
		echo "Error: Tailscale not running or not logged in"; \
		exit 1; \
	fi; \
	echo ""; \
	echo "Hostname: $$hostname"; \
	echo ""; \
	echo "Production URLs:"; \
	echo "  Web UI:   https://$$hostname:$(PROD_WEB_PORT)/"; \
	echo "  Hub API:  https://$$hostname:$(PROD_HUB_PORT)/"; \
	echo "  Streams:  https://$$hostname:$(PROD_STREAM_PORT)/"; \
	echo ""; \
	echo "Remote Worker Config (~/.config/remy/worker.yaml):"; \
	echo "  hubUrl: \"https://$$hostname:$(PROD_HUB_PORT)\""; \
	echo "  workerId: \"my-remote-worker\""; \
	echo "  workerSecret: \"$(WORKER_SECRET)\""; \
	echo ""; \
	echo "Or use environment variables:"; \
	echo "  export REMY_HUB_URL=https://$$hostname:$(PROD_HUB_PORT)"; \
	echo "  export REMY_WORKER_ID=my-remote-worker"; \
	echo "  export REMY_WORKER_SECRET=$(WORKER_SECRET)"; \
	echo ""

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
