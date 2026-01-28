# Remy

Remy is a personal agent coordination system (PACS) that manages AI conversations, executes tools across distributed workers, and tracks tasks.

## Architecture

```
┌─────────────────┐
│   Web App       │
│  (TanStack Start)│──── Postgres (via @remy/db)
└────────┬────────┘
         │
┌────────▼────────┐
│     Worker      │
│  (tool runtime) │
└─────────────────┘
```

**Packages:**
- **app**: TanStack Start web application with React UI, agent orchestration, and API
- **db**: Shared Drizzle ORM schema, migrations, and database client factory
- **cli**: Command-line interface (auth, migrations)
- **core**: Shared types, protocols, and Zod schemas
- **worker**: Tool execution runtime
- **tools**: Built-in tool plugins (filesystem, shell, web fetch, etc.)

## Quick Start

### Prerequisites

- [Bun](https://bun.sh/) (v1.0 or later)
- PostgreSQL

### Installation

```bash
git clone https://github.com/your-org/remy.git
cd remy
bun install
```

### Database Setup

Set `DATABASE_URL` in your `.env` file:

```bash
DATABASE_URL=postgresql://postgres:password@localhost:5432/remy
```

Push the schema to your database:

```bash
bun run db:push
```

### Start Development Environment

```bash
bun run dev
```

This starts the app and a local worker. Open http://localhost:3000 in your browser.

## Project Structure

```
packages/
  app/       # TanStack Start web application
  db/        # Shared database schema, migrations, client
  cli/       # Command-line interface
  core/      # Shared types, protocols, and schemas
  worker/    # Tool execution runtime
  tools/     # Built-in tool plugins
```

## Database Management

Database commands use [Drizzle Kit](https://orm.drizzle.team/kit-docs/overview):

```bash
bun run db:push       # Push schema to database (dev)
bun run db:generate   # Generate migration files from schema changes
bun run db:studio     # Open Drizzle Studio to browse data
```

## CLI

```bash
# OAuth authentication with Claude
bun packages/cli/src/index.ts auth login

# Show migration instructions
bun packages/cli/src/index.ts migrate
```

## Development

```bash
bun run dev           # Start app + worker
bun run dev:verbose   # Start with verbose logging
bun run dev:app       # Start only the web app
bun run typecheck     # TypeScript type checking
bun run test          # Run tests
bun run validate      # Lint + typecheck
```

## License

MIT
