# Remy

A self-hosted personal AI agent that coordinates tools across multiple devices. Remy runs centrally on a **Hub**, executes tools on distributed **Workers** (your laptop, a server, your phone), and serves a web **Client** for conversations, task management, and more.

## Why Remy?

- **Private** — runs on your own infrastructure, accesses your local data
- **Distributed** — tools execute wherever the data lives (laptop, server, NAS)
- **Autonomous** — scheduled automations run without user initiation
- **Safe** — human-in-the-loop approvals for sensitive operations
- **Extensible** — add new tools as plugins with a simple interface

## Architecture

```
┌─────────────────────────────────────┐
│           Web Client                │
│  React · TanStack Start · Zero     │
│  Chat, Tasks, Goals, Habits,       │
│  Approvals, Schedules              │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│             Hub                     │
│  Agent runtime (Pi SDK / Claude)    │
│  Tool routing · Approvals           │
│  Schedules · Thread management      │
│  PostgreSQL · Zero (real-time sync) │
└──────┬─────────────────┬────────────┘
       │                 │
┌──────▼──────┐   ┌──────▼──────┐
│  Worker A   │   │  Worker B   │
│  (laptop)   │   │  (server)   │
│  fs, shell, │   │  calendar,  │
│  browser    │   │  obsidian   │
└─────────────┘   └─────────────┘
```

The **Hub** (the `app` package) hosts the AI agent, routes tool calls to workers, manages threads/schedules/approvals, and serves the web UI. **Workers** register their available tools on startup and execute tool calls on behalf of the agent. The web **Client** uses [Zero](https://zero.rocicorp.dev/) for real-time sync — all data changes stream instantly to the browser.

### Packages

| Package  | Description                                                            |
| -------- | ---------------------------------------------------------------------- |
| `app`    | TanStack Start web application (frontend + API server + agent runtime) |
| `db`     | Drizzle ORM schema and database client (PostgreSQL)                    |
| `core`   | Shared types, protocols, and utilities                                 |
| `worker` | Tool execution runtime — runs on each device                           |
| `tools`  | Built-in tool plugins                                                  |
| `cli`    | CLI for setup and management                                           |

## Extending Remy

### Tool Plugins

Workers load tool plugins at startup. A plugin implements the `ToolPlugin` interface from `@remy/core`:

```typescript
import type { ToolPlugin } from "@remy/core";

export default {
  namespace: "mytools",

  tools: [
    {
      name: "greet",
      description: "Greet someone by name",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Name to greet" },
        },
        required: ["name"],
      },
    },
  ],

  async execute(toolName: string, args: unknown) {
    const { name } = args as { name: string };
    return { message: `Hello, ${name}!` };
  },
} satisfies ToolPlugin;
```

Register plugins in your worker config (`~/.config/remy/worker.yaml`):

```yaml
plugins:
  # From an npm package
  - package: "@remy/tools"
    config:
      fs:
        rootPath: /home/user
        allowWrite: true

  # From a local file
  - path: "./my-plugin.ts"
    enabled: true
```

Plugins can optionally implement `init(config)` for setup and `destroy()` for cleanup.

### Built-in Plugins

| Plugin            | Tools                                |
| ----------------- | ------------------------------------ |
| `fs`              | File read, write, list, search, edit |
| `shell`           | Execute shell commands               |
| `webfetch`        | Fetch and parse web content          |
| `web-search`      | Web search via Tavily                |
| `browser`         | Playwright-based web automation      |
| `google-calendar` | Google Calendar integration          |
| `obsidian`        | Obsidian vault (notes, tasks)        |
| `tasks`           | GTD-style task management            |
| `habits`          | Habit check-ins                      |
| `apple-health`    | Apple Health data                    |

### Schedules

Define automations as YAML files in `.remy/schedules/`:

```yaml
name: daily-standup
cron: "0 9 * * 1-5"
prompt: "Summarize my tasks for today and check my calendar."
allowedTools:
  - tasks_list
  - google-calendar_list_events
```

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) (v1.0+)
- PostgreSQL

### Setup

```bash
# Clone and install
git clone <repo-url>
cd remy
bun install

# Configure environment
cp .env.example .env
# Edit .env — set DATABASE_URL and ANTHROPIC_API_KEY

# Create the database and push schema
createdb remy
bun run db:push
```

### Run

```bash
# Start app + local worker
bun run dev

# Or with verbose logging
bun run dev:verbose
```

The web client will be available at **http://localhost:3000**.

### Other Commands

```bash
bun run typecheck       # Type-check the project
bun run validate        # Lint + typecheck
bun run test            # Run tests
bun run db:studio       # Browse data with Drizzle Studio
```

## License

MIT
