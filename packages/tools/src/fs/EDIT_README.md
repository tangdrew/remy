# fs:edit Tool

Sophisticated file editing with fuzzy matching support for string replacements.

## Usage

```typescript
import { editFile } from '@remy/tools/fs/edit'

const result = await editFile({
  filePath: '/path/to/file.ts',
  oldString: 'const x = 42;',
  newString: 'const x = 100;',
  replaceAll: false, // optional, default: false
})
```

## Features

### Fuzzy Matching Strategies

The edit tool tries multiple matching strategies in priority order:

1. **Exact Match** - Direct substring match
2. **Line-Trimmed** - Ignores leading/trailing whitespace on each line
3. **Block Anchor** - Matches by first and last lines of a block
4. **Whitespace Normalized** - Collapses multiple spaces/tabs  
5. **Indentation Flexible** - Matches regardless of base indentation level

### Indentation Preservation

The tool preserves original indentation when making replacements:

```typescript
// File content: '  function test() {\n    return 42;\n  }'
await editFile({
  filePath: 'test.ts',
  oldString: 'function test() {\n  return 42;\n}',
  newString: 'function test() {\n  return 100;\n}',
})
// Result: '  function test() {\n    return 100;\n  }'
// Original indentation preserved!
```

### Error Handling

- Returns `success: false` if oldString not found
- Returns `success: false` if multiple matches found (unless `replaceAll: true`)
- Reports which matching strategy was used

## API

### Input

```typescript
interface EditArgs {
  filePath: string    // Absolute path to file
  oldString: string   // Text to find and replace
  newString: string   // Replacement text
  replaceAll?: boolean // Replace all occurrences (default: false)
}
```

### Output

```typescript
interface EditResult {
  success: boolean
  replacements?: number    // Number of replacements made
  strategy?: string        // Matching strategy used
  error?: string          // Error message if failed
  matchCount?: number     // Total matches found (for multiple match errors)
}
```

## Examples

### Basic Replacement

```typescript
const result = await editFile({
  filePath: '/path/to/file.ts',
  oldString: 'Hello',
  newString: 'Hi',
})
// { success: true, replacements: 1, strategy: 'exact' }
```

### Replace All Occurrences

```typescript
const result = await editFile({
  filePath: '/path/to/file.ts',
  oldString: 'TODO',
  newString: 'DONE',
  replaceAll: true,
})
// { success: true, replacements: 5, strategy: 'exact' }
```

### Fuzzy Match with Different Indentation

```typescript
// File has different indentation than search pattern
const result = await editFile({
  filePath: '/path/to/file.ts',
  oldString: 'if (x > 0) {\n  return true;\n}',
  newString: 'if (x > 0) {\n  return false;\n}',
})
// { success: true, replacements: 1, strategy: 'line-trimmed' }
```

### Block Anchor Matching

```typescript
// Replace entire block by matching first and last lines
const result = await editFile({
  filePath: '/path/to/file.ts',
  oldString: 'function test() {\n  // any content\n}',
  newString: 'function test() {\n  return 500;\n}',
})
// { success: true, replacements: 1, strategy: 'block-anchor' }
```

## Integration with FsPlugin

The edit tool is available through the FsPlugin:

```typescript
const plugin = new FsPlugin()
await plugin.init({ rootPath: '/workspace', allowWrite: true })

const result = await plugin.execute('edit', {
  path: 'src/app.ts',  // Relative to rootPath
  oldString: 'const version = "1.0.0";',
  newString: 'const version = "2.0.0";',
})
```

## Tests

Run tests with:

```bash
bun test packages/tools/src/fs/edit.test.ts
```

All 19 tests covering:
- Exact matching
- Line-trimmed matching
- Block anchor matching
- Whitespace normalization
- Indentation flexibility
- Error handling
- Edge cases
