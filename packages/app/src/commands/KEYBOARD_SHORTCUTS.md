# Keyboard Shortcuts Best Practices

This document outlines the best practices for implementing keyboard shortcuts in the Remy app to prevent conflicts with system functionality and ensure a good user experience.

## Core Principles

### 1. Never Hijack System Shortcuts

System shortcuts must ALWAYS work. The following shortcuts are protected and will never be intercepted:

| Shortcut | Action | Platform |
|----------|--------|----------|
| Cmd/Ctrl+C | Copy | All |
| Cmd/Ctrl+V | Paste | All |
| Cmd/Ctrl+X | Cut | All |
| Cmd/Ctrl+A | Select All | All |
| Cmd/Ctrl+Z | Undo | All |
| Cmd/Ctrl+Shift+Z | Redo | All |
| Cmd/Ctrl+Y | Redo | Windows |
| Cmd/Ctrl+F | Find | All |

These are defined in `shortcuts.ts` in the `RESERVED_SYSTEM_SHORTCUTS` set.

### 2. Use the Command Registry

Always register shortcuts through the command registry (`src/commands/`) rather than adding `addEventListener` directly. The registry provides:

- **Conflict detection**: Warns about duplicate shortcuts in development
- **System shortcut protection**: Automatically skips reserved shortcuts
- **Context awareness**: Shortcuts only activate in appropriate contexts
- **Text input handling**: Properly skips when user is typing

### 3. Check for Modifier Keys in Custom Handlers

If you must use `addEventListener` directly (rare cases), always check for modifier keys:

```typescript
// GOOD: Check for modifiers before handling
const handleKeyDown = (event: KeyboardEvent) => {
  // Never intercept shortcuts with Cmd/Ctrl modifier
  if (event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  // Also skip if user is typing
  if (isTextInput(event.target)) {
    return;
  }

  // Now safe to handle plain key presses
  if (event.key === 'e') {
    event.preventDefault();
    expandAll();
  }
};
```

```typescript
// BAD: Intercepts Cmd+C, Cmd+E, etc.
const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'e') {
    event.preventDefault();  // This breaks Cmd+E!
    expandAll();
  }
};
```

### 4. Respect Text Input Context

When a user is typing in an input field, textarea, or contentEditable:

- **Single-key shortcuts** (like `c`, `e`, `x`) should NOT activate
- **Modifier shortcuts** (like `Cmd+K`) CAN activate
- **Shift+letter** should NOT activate (used for capitals)

The `isTextInput()` function in `shortcuts.ts` handles this detection.

## Shortcut Patterns

### Recommended Patterns

| Pattern | Example | Use Case |
|---------|---------|----------|
| Single letter | `c` | Quick actions (when not typing) |
| G-prefix sequence | `g t`, `g i` | Navigation (Linear/Gmail style) |
| Cmd + letter | `Cmd+K` | Global actions that work everywhere |
| Cmd+Shift + letter | `Cmd+Shift+A` | Secondary global actions |

### Patterns to Avoid

| Pattern | Reason |
|---------|--------|
| Cmd+C, Cmd+V, Cmd+X | Reserved for clipboard |
| Cmd+A | Reserved for select all |
| Cmd+Z, Cmd+Shift+Z | Reserved for undo/redo |
| Cmd+F | Reserved for find |
| Shift+letter alone | Conflicts with typing capitals |

## Adding a New Shortcut

1. **Define in a command group** (`src/commands/groups/*.ts`):

```typescript
export const myCommands: Command[] = [
  {
    id: "my-feature:action",
    label: "Do Action",
    shortcut: { key: "d", meta: true },  // Cmd+D
    contexts: ["my-context"],  // Optional: limit to specific pages
    execute: ({ navigate }) => {
      // action logic
    },
  },
];
```

2. **Register the command group** in `registry.ts`:

```typescript
import { myCommands } from "./groups/my-feature";

const allCommands: Command[] = [
  ...globalCommands,
  ...myCommands,
  // ...
];
```

3. **Check for conflicts** - the registry will warn in development if your shortcut conflicts with another command in the same context.

## Context-Based Shortcuts

Commands can be limited to specific contexts:

```typescript
{
  id: "tasks:complete",
  label: "Complete Task",
  shortcut: { key: "x" },
  contexts: ["tasks:selected"],  // Only active when a task is selected
  execute: async ({ selectedIds }) => {
    // ...
  },
}
```

Available contexts are defined in `types.ts` as `RouteContext`.

## Testing Shortcuts

When adding or modifying shortcuts, test:

1. **System shortcuts still work**: Cmd+C, Cmd+V, Cmd+A, Cmd+Z
2. **Typing works**: Can type in input fields without triggering shortcuts
3. **Context is respected**: Shortcut only works in intended context
4. **No console warnings**: Check for conflict warnings in dev tools

## Files Reference

- `src/commands/shortcuts.ts` - Main keyboard handling logic
- `src/commands/registry.ts` - Command registration and conflict detection
- `src/commands/types.ts` - Type definitions
- `src/commands/groups/*.ts` - Command definitions by feature
