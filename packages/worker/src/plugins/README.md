# Plugin System

The plugin system enables loading and managing tool plugins from npm packages or local file paths.

## Architecture

The plugin system consists of two main components:

1. **Loader** (`loader.ts`) - Loads plugins from various sources
2. **Registry** (`registry.ts`) - Manages loaded plugins and routes tool execution

## Usage

```typescript
import { loadPlugins, PluginRegistry } from '@remy/worker'
import { loadConfig } from '@remy/worker/config'

// Load worker configuration
const config = loadConfig()

// Load plugins from configuration
const plugins = await loadPlugins(config.plugins)

// Create registry and register all plugins
const registry = new PluginRegistry()
for (const plugin of plugins) {
  registry.register(plugin)
}

// List available tools
const tools = registry.getAllTools()
console.log(
  'Available tools:',
  tools.map((t) => t.name)
)

// Execute a tool
const result = await registry.execute('fs:readFile', {
  path: '/etc/hosts',
})
```

## Plugin Configuration

Plugins are configured in `worker.yaml`:

```yaml
plugins:
  # npm package
  - package: '@remy/tool-fs'
    enabled: true
    config:
      maxFileSize: 1048576

  # Local file path
  - path: './custom-tools/my-plugin.ts'
    enabled: true

  # Disabled plugin
  - package: '@remy/tool-experimental'
    enabled: false
    disabledTools: ['dangerousTool']
```

## Creating Plugins

Plugins must implement the `ToolPlugin` interface from `@remy/core`:

```typescript
import type { ToolPlugin } from '@remy/core'

export default {
  namespace: 'mytools',

  tools: [
    {
      name: 'greet',
      description: 'Greet someone',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
    },
  ],

  async init(config: unknown) {
    // Optional: Initialize plugin
  },

  async execute(toolName: string, args: unknown) {
    if (toolName === 'greet') {
      const { name } = args as { name: string }
      return { message: `Hello, ${name}!` }
    }
    throw new Error(`Unknown tool: ${toolName}`)
  },

  async destroy() {
    // Optional: Cleanup
  },
} satisfies ToolPlugin
```

## Tool Naming

Tools can be referenced by:

- **Qualified name**: `namespace:toolName` (e.g., `fs:readFile`)
- **Unqualified name**: `toolName` (e.g., `readFile`) - only if no naming conflict

The registry automatically indexes both forms for convenience.

## Error Handling

The plugin system provides specific error types:

- `PluginLoadError` - Plugin failed to load
- `ToolExecutionError` - Tool execution failed
- `DuplicateNamespaceError` - Namespace conflict

All errors include detailed context for debugging.

## Design Principles

This module follows **deep module** design:

- **Simple interface**: 3 main functions (`loadPlugin`, `loadPlugins`, `PluginRegistry`)
- **Deep implementation**: Handles loading, validation, namespacing, routing, lifecycle
- **Error elimination**: Invalid plugins are rejected at load time
- **Sensible defaults**: Works with minimal configuration

See `/docs/design.md` for more architectural details.
