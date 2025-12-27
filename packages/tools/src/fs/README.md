# Filesystem Tools

This directory contains individual filesystem tool implementations for the Remy agent hub.

## Tools

### `fs:glob` - Pattern-based File Search

Fast file search using glob patterns with built-in `.gitignore` support.

**Features:**
- Uses Bun.Glob for fast pattern matching
- Respects `.gitignore` by default
- Sorts results by modification time (most recent first)
- Returns relative paths from search directory

**Usage:**
```typescript
import { globTool } from '@remy/tools/fs'

const result = await globTool.execute('glob', {
  pattern: '**/*.ts',     // Glob pattern
  path: '/workspace'      // Optional: directory to search
})

// result.matches = ['src/index.ts', 'src/utils.ts', ...]
```

**Schema:**
```typescript
{
  pattern: string   // Required: Glob pattern (e.g., "**/*.ts")
  path?: string     // Optional: Directory to search (defaults to cwd)
}
```

### `fs:grep` - Content Search with Regex

Search file contents using regex patterns with optional file filtering.

**Features:**
- Uses ripgrep (rg) when available for blazing-fast search
- Falls back to manual search if ripgrep unavailable
- Returns file paths with line numbers and matched content
- Supports file pattern filtering via `include` parameter
- Respects common ignore patterns (node_modules, .git, etc.)

**Usage:**
```typescript
import { grepTool } from '@remy/tools/fs'

const result = await grepTool.execute('grep', {
  pattern: 'TODO|FIXME',           // Regex pattern
  path: '/workspace',              // Optional: directory to search
  include: '*.{ts,js}'             // Optional: file pattern filter
})

// result.matches = [
//   { file: 'src/index.ts', lineNumber: 42, line: '// TODO: refactor' },
//   ...
// ]
```

**Schema:**
```typescript
{
  pattern: string   // Required: Regex pattern
  path?: string     // Optional: Directory to search (defaults to cwd)
  include?: string  // Optional: File pattern (e.g., "*.ts", "*.{js,jsx}")
}
```

## Development

### Running Tests

```bash
# Run all fs tool tests
bun test src/fs/glob.test.ts src/fs/grep.test.ts

# Run with coverage
bun test src/fs/ --coverage
```

### Test Coverage

Both tools have comprehensive test coverage:

- **glob.test.ts**: 10 tests covering pattern matching, .gitignore, sorting, error cases
- **grep.test.ts**: 13 tests covering regex search, file filtering, ripgrep fallback, error cases

### Architecture

Both tools follow the MCP (Model Context Protocol) tool definition pattern:

```typescript
interface ToolDefinition {
  name: string
  description: string
  inputSchema: JSONSchema
  annotations?: {
    readOnlyHint?: boolean
    idempotentHint?: boolean
  }
  execute: (name: string, args: unknown) => Promise<ToolResult>
}
```

This allows them to be:
1. Used standalone as individual tools
2. Integrated into the FsPlugin for worker agents
3. Exposed via MCP to external clients

## Implementation Notes

### Glob Implementation

- Uses `Bun.Glob` for efficient pattern matching
- Manually parses `.gitignore` for filtering (as Bun.Glob doesn't auto-respect it)
- Sorts by `mtime` (modification time) for most-recent-first ordering
- Returns relative paths for portability

### Grep Implementation

- Checks for ripgrep (`rg`) availability using `which rg`
- Ripgrep provides 10-100x faster search for large codebases
- Manual fallback implements recursive directory traversal
- Skips binary files and permission-denied files gracefully
- Parses ripgrep output format: `filename:lineNumber:content`

## Future Enhancements

- [ ] Add `fs:edit` tool for pattern-based file editing
- [ ] Support multiple glob patterns in single query
- [ ] Add context lines option to grep (before/after)
- [ ] Support for custom ignore patterns
- [ ] Incremental search results via streaming
