# Remy Development Makefile
# Provides easy commands for local and Tailscale-accessible development

# Default ports
HUB_PORT ?= 3100
STREAM_PORT ?= 4437
WEB_PORT ?= 3000

# Tailscale binary (macOS app location)
TAILSCALE := /Applications/Tailscale.app/Contents/MacOS/Tailscale

# Get Tailscale hostname
TS_HOSTNAME = $(shell $(TAILSCALE) status --json 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['Self']['DNSName'].rstrip('.'))" 2>/dev/null)

.PHONY: help dev web ts-up ts-down ts-status ts-info clean

#------------------------------------------------------------------------------
# Help
#------------------------------------------------------------------------------
help:
	@echo "Remy Development Commands"
	@echo "========================="
	@echo ""
	@echo "Local Development:"
	@echo "  make dev              - Start hub + streams + worker (binds to 0.0.0.0)"
	@echo "  make web              - Start web UI (binds to 0.0.0.0)"
	@echo ""
	@echo "Tailscale:"
	@echo "  make ts-up            - Start HTTPS proxies via Tailscale serve"
	@echo "  make ts-down          - Stop Tailscale serves"
	@echo "  make ts-status        - Show Tailscale serve status"
	@echo "  make ts-info          - Show Tailscale URLs for your devices"
	@echo ""
	@echo "Workflow for iPhone/iPad Access:"
	@echo "  1. Terminal 1: make dev"
	@echo "  2. Terminal 2: make web"
	@echo "  3. Run: make ts-up"
	@echo "  4. Run: make ts-info  (to get URLs and .env config)"

#------------------------------------------------------------------------------
# Local Development (binds to 0.0.0.0 for Tailscale access)
#------------------------------------------------------------------------------
dev:
	bun run dev

web:
	@echo "Starting web UI..."
	@if [ -n "$(TS_HOSTNAME)" ]; then \
		echo "Tailscale detected: $(TS_HOSTNAME)"; \
		echo "Run 'make ts-up' then 'make ts-info' for device URLs."; \
	fi
	cd packages/web && bun vite dev --port $(WEB_PORT) --host 0.0.0.0

#------------------------------------------------------------------------------
# Tailscale Commands
#------------------------------------------------------------------------------

# Start HTTPS serves for all ports
ts-up:
	@echo "Starting Tailscale HTTPS serves..."
	@$(TAILSCALE) serve --bg --https=$(HUB_PORT) http://localhost:$(HUB_PORT)
	@$(TAILSCALE) serve --bg --https=$(STREAM_PORT) http://localhost:$(STREAM_PORT)
	@$(TAILSCALE) serve --bg --https=$(WEB_PORT) http://localhost:$(WEB_PORT)
	@echo ""
	@$(MAKE) --no-print-directory ts-info

# Stop all serves
ts-down:
	@echo "Stopping Tailscale serves..."
	@$(TAILSCALE) serve reset
	@echo "Done."

# Show serve status
ts-status:
	@$(TAILSCALE) serve status

# Show connection info and test
ts-info:
	@echo ""
	@echo "Tailscale Connection Info"
	@echo "========================="
	@if [ -z "$(TS_HOSTNAME)" ]; then \
		echo "Error: Tailscale not running or not logged in"; \
		exit 1; \
	fi
	@echo ""
	@echo "Hostname: $(TS_HOSTNAME)"
	@echo ""
	@echo "Access URLs for your devices:"
	@echo "  Web UI:   https://$(TS_HOSTNAME):$(WEB_PORT)/"
	@echo "  Hub API:  https://$(TS_HOSTNAME):$(HUB_PORT)/"
	@echo "  Streams:  https://$(TS_HOSTNAME):$(STREAM_PORT)/"
	@echo ""
	@echo "Web App Environment (add to packages/web/.env):"
	@echo "  VITE_HUB_URL=https://$(TS_HOSTNAME):$(HUB_PORT)"
	@echo "  VITE_STREAM_URL=https://$(TS_HOSTNAME):$(STREAM_PORT)/v1/stream/state:default"
	@echo ""
	@echo "Testing connectivity..."
	@if curl -s -m 2 https://$(TS_HOSTNAME):$(HUB_PORT)/health >/dev/null 2>&1; then \
		echo "  Hub:     OK"; \
	else \
		echo "  Hub:     NOT REACHABLE (is 'make dev' running?)"; \
	fi
	@if curl -s -m 2 -o /dev/null https://$(TS_HOSTNAME):$(WEB_PORT) 2>&1; then \
		echo "  Web:     OK"; \
	else \
		echo "  Web:     NOT REACHABLE (is 'make web' running?)"; \
	fi

#------------------------------------------------------------------------------
# Cleanup
#------------------------------------------------------------------------------
clean: ts-down
	@echo "Cleanup complete."
