# @remy/cli

Command-line interface for running Remy PACS components.

## Installation

```bash
bun install
```

## Usage

The `remy` CLI provides commands for running different Remy components:

### Dev Command

Start all Remy components (hub + worker + client) in a single process for development:

```bash
remy dev
```

Options:

- `-p, --port <port>` - Hub server port (default: 3000)
- `--hub-url <url>` - Hub URL for worker connection (default: http://localhost:<port>)
- `-v, --verbose` - Enable verbose logging

The dev command:

- Starts an in-memory PGlite database
- Starts the hub server on the specified port
- Starts a worker with dev defaults (worker ID: `dev-worker-1`)
- Handles graceful shutdown on SIGINT/SIGTERM

### Help

```bash
remy --help
remy dev --help
```

## Development

Run the CLI locally:

```bash
bun run src/index.ts dev
```

## Package Structure

```
packages/cli/
├── src/
│   ├── index.ts          # Main CLI entry point
│   └── commands/
│       └── dev.ts        # Dev command implementation
├── package.json          # Package manifest with bin entry
├── tsconfig.json         # TypeScript configuration
└── README.md            # This file
```

## Future Commands

- `remy hub` - Start only the hub server
- `remy worker` - Start only a worker
- `remy client` - Start only the TUI client
