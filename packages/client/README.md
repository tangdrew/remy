# Remy Client TUI

Terminal-based UI for interacting with Remy PACS hub.

## Installation

```bash
bun install
```

## Running

```bash
bun dev
```

## Theming

The client supports multiple color themes. Set the theme via environment variable:

```bash
REMY_THEME=nord bun dev
```

Available themes:

- `opencode` (default) - VS Code inspired dark theme
- `catppuccin-mocha` - Warm, pastel dark theme
- `nord` - Arctic, north-bluish color palette
- `gruvbox-dark` - Retro groove color scheme

### Using Themes in Components

Wrap your app with ThemeProvider and use the `useTheme` hook:

```tsx
import { ThemeProvider, useTheme } from "./theme";

function MyComponent() {
  const { theme } = useTheme();
  return <text fg={theme.colors.primary}>Themed text</text>;
}

<ThemeProvider>
  <MyComponent />
</ThemeProvider>;
```

## Components

### Markdown

Renders markdown content with syntax highlighting:

````tsx
import { Markdown } from "./components/Markdown";

<Markdown content="# Hello\n\nThis is **bold** and *italic*.\n\n```typescript\nconst x = 42;\n```" />;
````

Supports:

- Headers (# ## ###)
- Bold (**text**)
- Italic (_text_)
- Inline code (`code`)
- Code blocks (```lang)
- Lists (- item)
- Links ([text](url))

### CodeBlock

Renders code with syntax highlighting:

```tsx
import { CodeBlock } from "./components/CodeBlock";

<CodeBlock code="const x = 42;" language="typescript" />;
```

### ToolDetails

Displays detailed information about tool execution with collapsible sections.

**Features:**

- Color-coded status indicators (yellow=pending, cyan=running, green=completed, red=error/cancelled)
- Animated spinner for running tools
- JSON-formatted arguments and results
- Duration tracking (updates in real-time for running tools)
- Expandable/collapsible details view

**Usage:**

```tsx
import { ToolDetails } from './components/ToolDetails'
import { useToolCalls } from './hooks/useLiveStore'

const toolCalls = useToolCalls({ thread_id: currentThreadId })
const [expanded, setExpanded] = useState(false)

<ToolDetails
  toolCall={toolCalls[0]}
  expanded={expanded}
  onToggle={() => setExpanded(!expanded)}
/>
```

### DiffView

Renders file diffs with inline or side-by-side display modes.

**Features:**

- Inline mode: +/- prefix with green/red colors
- Side-by-side mode: two columns (auto-enabled for terminals >120 columns)
- Auto mode: automatically selects based on terminal width
- Line numbers
- Change statistics (+insertions, -deletions)
- Simple LCS-based diff algorithm

**Usage:**

```tsx
import { DiffView } from "./components/DiffView";

<DiffView
  oldContent={originalFileContent}
  newContent={modifiedFileContent}
  filename="path/to/file.ts"
  mode="auto" // or "inline" or "side-by-side"
/>;
```

### StreamingIndicator

Animated indicator showing when the agent is thinking/working.

**Features:**

- Smooth braille spinner animation
- Elapsed time display
- Customizable label
- Subtle visual effects (dim text for "pulsing" effect)

**Usage:**

```tsx
import { StreamingIndicator } from "./components/StreamingIndicator";

<StreamingIndicator
  isStreaming={isStreaming}
  label="Thinking" // optional, defaults to "Thinking"
/>;
```

## Development

This project was created using `bun create tui`. [create-tui](https://git.new/create-tui) is the easiest way to get started with OpenTUI.
