# Missing Features: OpenCode vs Remy Client TUI

This document identifies features present in [OpenCode](https://github.com/sst/opencode) that are missing from the Remy Client TUI, ordered by importance from a user's perspective.

---

## Priority 1: Critical (Core User Experience)

### 1. Undo/Redo System

**What it does:** Allows users to undo their last message AND revert any file changes the AI made, using Git snapshots.

**Why it matters:** This is the #1 safety net for users. Mistakes happen, and users need to easily recover from bad AI responses or accidental file modifications.

**How to implement:**

1. Before each assistant action, create a Git snapshot (stash or commit)
2. Store a stack of snapshots in the store state
3. Add `undo` action that:
   - Removes the last message pair (user + assistant)
   - Reverts files to the previous Git snapshot
   - Pushes current state to redo stack
4. Add `redo` action that restores from redo stack
5. Add keybindings: `Ctrl+z` for undo, `Ctrl+y` for redo
6. Update `ChatView` to show undo/redo availability in help bar

**Files to modify:**

- `packages/client/src/store/index.ts` - Add undo/redo stacks and actions
- `packages/client/src/components/ChatView.tsx` - Add keybindings
- `packages/hub/src/` - Add Git snapshot endpoints

---

### 2. Session Persistence & Resume

**What it does:** Saves all sessions automatically and allows users to resume any previous conversation.

**Why it matters:** Users lose all context when they close the terminal. This is unacceptable for development workflows that span multiple sessions.

**How to implement:**

1. Sessions should persist to the hub's database (already partially there with threads)
2. Add `/sessions` command to list previous sessions
3. Add session metadata: title, last activity, message count
4. Implement session forking (branch from any message point)
5. Add keybinding `Ctrl+x l` to open session list
6. Store session state including:
   - All messages
   - File snapshots at key points
   - Tool execution history

**Files to modify:**

- `packages/hub/src/db/schema.sql` - Add session metadata fields
- `packages/client/src/components/SessionList.tsx` - New component
- `packages/client/src/store/index.ts` - Add session management

---

### 3. Context Compaction/Summarization

**What it does:** Automatically summarizes long conversations to reduce token usage while preserving important context.

**Why it matters:** Long coding sessions can exceed context limits, causing degraded responses or errors. Users shouldn't have to manually manage this.

**How to implement:**

1. Track token count for current session
2. When approaching limit (configurable threshold), trigger compaction
3. Send summarization request to a smaller/cheaper model
4. Replace older messages with summary while preserving:
   - Recent messages (last N)
   - Critical context (file paths, decisions)
   - Tool results that are still relevant
5. Add `/compact` command for manual trigger
6. Show token usage indicator in UI

**Files to modify:**

- `packages/hub/src/agent/` - Add compaction logic
- `packages/client/src/components/ChatView.tsx` - Token counter display
- `packages/core/src/types/` - Add compaction message type

---

### 4. Rich Text & Markdown Rendering

**What it does:** Renders markdown formatting, syntax-highlighted code blocks, and diffs in messages.

**Why it matters:** Raw text makes it extremely difficult to read code, understand structure, or review changes. This is a coding assistant - code readability is paramount.

**How to implement:**

1. Add markdown parsing library (e.g., `marked` or `markdown-it`)
2. Add syntax highlighting (e.g., `highlight.js` or `shiki`)
3. Create `MarkdownRenderer` component that handles:
   - Headers, lists, bold/italic
   - Code blocks with language detection
   - Inline code
   - Diff rendering (side-by-side or unified)
4. Integrate into `ChatView` message rendering
5. Add toggle for raw/rendered view

**Files to modify:**

- `packages/client/src/components/MarkdownRenderer.tsx` - New component
- `packages/client/src/components/ChatView.tsx` - Use renderer
- `packages/client/package.json` - Add dependencies

---

### 5. File References with Fuzzy Search

**What it does:** Type `@` to fuzzy-search and reference files from your project in the chat.

**Why it matters:** Users constantly need to reference files. Typing full paths is tedious and error-prone. This dramatically speeds up the workflow.

**How to implement:**

1. Detect `@` character in input
2. Show fuzzy search dropdown overlay
3. Index project files (respect `.gitignore`)
4. As user types after `@`, filter and rank results
5. On selection:
   - Insert file reference syntax
   - Optionally preview/include file content
6. Support image drag-and-drop for multi-modal models

**Files to modify:**

- `packages/client/src/components/FileSearch.tsx` - New component
- `packages/client/src/components/ChatView.tsx` - Integrate search
- `packages/hub/src/` - Add file listing endpoint

---

## Priority 2: High (Productivity Boosters)

### 6. Slash Commands System

**What it does:** Extensible command system (`/help`, `/models`, `/export`, `/new`, etc.)

**Why it matters:** Power users need quick access to common actions without navigating menus or remembering keybindings.

**How to implement:**

1. Create command registry with:
   - Command name and aliases
   - Description
   - Handler function
   - Optional argument schema
2. Built-in commands:
   - `/help` - Show all commands
   - `/new` or `/clear` - Start new session
   - `/models` - List and switch models
   - `/export` - Export to markdown
   - `/sessions` - Browse sessions
   - `/quit` - Exit
3. Detect `/` at start of input
4. Show autocomplete dropdown
5. Support custom commands from config files

**Files to modify:**

- `packages/client/src/commands/` - New directory
- `packages/client/src/components/CommandPalette.tsx` - New component
- `packages/client/src/components/ChatView.tsx` - Detect and route commands

---

### 7. Model Selection & Switching

**What it does:** View available models, switch between them mid-session, configure defaults.

**Why it matters:** Different tasks benefit from different models. Users need flexibility without restarting.

**How to implement:**

1. Fetch available models from hub
2. Store current model in session state
3. Add `/models` command to list available models
4. Add model indicator in status bar
5. Add keybinding `F2` to cycle recent models
6. Persist model preference per project
7. Support model format: `provider/model-name`

**Files to modify:**

- `packages/client/src/store/index.ts` - Add currentModel state
- `packages/client/src/components/StatusBar.tsx` - Show current model
- `packages/hub/src/` - Add models endpoint

---

### 8. Theming System

**What it does:** Multiple color themes (dark/light variants, popular schemes like Catppuccin, Nord, etc.)

**Why it matters:** Users spend hours in this interface. Visual customization reduces eye strain and improves experience.

**How to implement:**

1. Define theme schema:
   - Background, foreground colors
   - Accent colors for each role
   - Border colors
   - Syntax highlighting palette
2. Bundle 5-10 popular themes
3. Add `/themes` command to list and switch
4. Support custom themes via config file
5. Auto-detect system dark/light preference
6. Store preference persistently

**Files to modify:**

- `packages/client/src/themes/` - New directory
- `packages/client/src/store/index.ts` - Add theme state
- All components - Use theme colors instead of hardcoded values

---

### 9. Message Scrolling & Navigation

**What it does:** Keyboard shortcuts to scroll through message history (Page Up/Down, Home/End, etc.)

**Why it matters:** Long conversations are unusable without proper navigation. Users need to reference earlier context.

**How to implement:**

1. Track scroll position in chat view
2. Add keybindings:
   - `Page Up` / `Page Down` - Scroll by page
   - `Ctrl+Home` / `Ctrl+End` - Jump to first/last
   - `Ctrl+Up` / `Ctrl+Down` - Scroll by line
3. Add scroll position indicator
4. Implement smooth scrolling with acceleration
5. Auto-scroll to bottom on new messages (unless user scrolled up)
6. Show "Jump to bottom" indicator when scrolled up

**Files to modify:**

- `packages/client/src/components/ChatView.tsx` - Add scroll handling
- `packages/client/src/hooks/useScrollable.ts` - New hook

---

### 10. Tool Execution Details Toggle

**What it does:** Show/hide detailed tool execution info (arguments, timing, full output).

**Why it matters:** Users need to understand what the AI is doing, but verbose output clutters the conversation.

**How to implement:**

1. Store tool call details in message metadata
2. Add collapsible section for tool calls
3. Toggle individual tool calls or all at once
4. Show:
   - Tool name and timing
   - Arguments (formatted JSON)
   - Output/result (truncated with expand)
   - Success/failure status
5. Add `/details` command and keybinding `Ctrl+x d`

**Files to modify:**

- `packages/client/src/components/ToolCallView.tsx` - New component
- `packages/client/src/components/ChatView.tsx` - Integrate
- `packages/client/src/store/index.ts` - Add showToolDetails state

---

## Priority 3: Medium (Power User Features)

### 11. External Editor Integration

**What it does:** Open an external editor (vim, VS Code, etc.) to compose long messages.

**Why it matters:** Complex prompts with code examples are painful to write in a single-line input.

**How to implement:**

1. Detect `/editor` command or `Ctrl+x e` keybinding
2. Create temporary file with current input
3. Open with `$EDITOR` or configured editor
4. Watch for file save
5. Read content back into input field
6. Clean up temporary file

**Files to modify:**

- `packages/client/src/components/ChatView.tsx` - Add editor trigger
- `packages/client/src/utils/editor.ts` - New utility

---

### 12. Session Export

**What it does:** Export the current conversation to Markdown, JSON, or other formats.

**Why it matters:** Users need to share conversations, document solutions, or archive important sessions.

**How to implement:**

1. Add `/export` command
2. Support formats:
   - Markdown (with code blocks)
   - JSON (full data)
   - HTML (styled)
3. Write to file or copy to clipboard
4. Include metadata: date, model, project

**Files to modify:**

- `packages/client/src/utils/export.ts` - New utility
- `packages/client/src/commands/export.ts` - Command handler

---

### 13. Session Sharing

**What it does:** Generate shareable URLs for conversations.

**Why it matters:** Team collaboration, getting help, documenting issues all require sharing sessions.

**How to implement:**

1. Add `/share` command
2. Upload session to sharing service
3. Generate unique URL
4. Support modes: manual, auto, disabled
5. Add `/unshare` to revoke
6. Show share status in session list

**Files to modify:**

- `packages/hub/src/` - Add sharing endpoints
- `packages/client/src/commands/share.ts` - Command handler

---

### 14. Configurable Keybindings

**What it does:** Remap any keybinding to user preference.

**Why it matters:** Users have muscle memory from their editors. Conflicts cause frustration.

**How to implement:**

1. Define all actions with default keybindings
2. Load user overrides from config file
3. Support leader key pattern (like vim)
4. Document all available actions
5. Validate for conflicts

**Files to modify:**

- `packages/client/src/config/keybindings.ts` - New file
- All components - Use keybinding registry

---

### 15. Multi-line Input

**What it does:** Compose multi-line messages without sending on Enter.

**Why it matters:** Code snippets, detailed prompts, and formatted content require multiple lines.

**How to implement:**

1. Change input to textarea component
2. `Shift+Enter` for newline
3. `Enter` to send (or make configurable)
4. Auto-resize input area
5. Show line count indicator

**Files to modify:**

- `packages/client/src/components/ChatView.tsx` - Update input handling

---

### 16. AGENTS.md Support

**What it does:** Auto-discover and use project-specific instructions from AGENTS.md or CLAUDE.md files.

**Why it matters:** Project context is essential for accurate responses. Users shouldn't repeat setup every session.

**How to implement:**

1. On session start, scan for instruction files:
   - `AGENTS.md`, `CLAUDE.md`, `.github/AGENTS.md`
   - Custom patterns from config
2. Include content in system prompt
3. Add `/init` command to generate/update AGENTS.md
4. Show indicator when instructions are active

**Files to modify:**

- `packages/hub/src/agent/` - Add instruction loading
- `packages/client/src/components/StatusBar.tsx` - Show indicator

---

## Priority 4: Nice to Have (Polish & Power Features)

### 17. Custom Agents

**What it does:** Define specialized agents with different prompts, tools, and behaviors.

**Why it matters:** Different tasks (planning vs. coding vs. reviewing) benefit from different agent configurations.

**How to implement:**

1. Define agent schema:
   - Name, description
   - System prompt
   - Allowed tools
   - Model override
   - Temperature
2. Built-in agents: Build, Plan, Explore
3. Custom agents via config files
4. Tab to cycle between agents
5. `/agents` command to list and switch

---

### 18. LSP Integration

**What it does:** Use LSP diagnostics to provide better context to the AI.

**Why it matters:** The AI should know about type errors, lint issues, and other diagnostics automatically.

**How to implement:**

1. Detect project languages
2. Start appropriate LSP servers
3. Collect diagnostics for open/modified files
4. Include relevant diagnostics in context
5. Support custom LSP server configuration

---

### 19. MCP Server Support

**What it does:** Connect to Model Context Protocol servers for additional tools and context.

**Why it matters:** MCP is becoming a standard for extending AI capabilities. Users want to add custom tools.

**How to implement:**

1. Add MCP client library
2. Support local (spawn process) and remote servers
3. Register MCP tools with hub
4. Handle OAuth for authenticated servers
5. Per-agent tool filtering

---

### 20. Plugin/Hook System

**What it does:** Allow users to add custom behavior via plugins.

**Why it matters:** Every project has unique needs. Extensibility future-proofs the tool.

**How to implement:**

1. Define hook points:
   - `session.start`, `session.end`
   - `message.before`, `message.after`
   - `tool.execute.before`, `tool.execute.after`
   - `compaction.before`
2. Load plugins from `.remy/plugins/` or config
3. TypeScript/JavaScript plugin API
4. Provide SDK access

---

### 21. GitHub Integration

**What it does:** Create PRs, respond to issues, run in CI/CD.

**Why it matters:** Development workflows center on GitHub. Integration eliminates context switching.

**How to implement:**

1. GitHub Action for CI/CD use
2. `/opencode` comment trigger in issues/PRs
3. Auto-create branches and PRs
4. Link sessions to issues

---

### 22. Web Search & Code Search

**What it does:** Search the web or code repositories from within the chat.

**Why it matters:** Developers constantly need to look up documentation, examples, and solutions.

**How to implement:**

1. Add `websearch` and `codesearch` tools
2. Integrate search provider (Exa, Serper, etc.)
3. Show search results in expandable format
4. Link to sources

---

### 23. Sidebar Toggle

**What it does:** Collapse/expand the thread list sidebar.

**Why it matters:** More screen space for the chat on small terminals.

**How to implement:**

1. Add sidebar visibility state
2. Keybinding to toggle (e.g., `Ctrl+b`)
3. Smooth transition animation
4. Persist preference

---

### 24. Confirmation Dialogs

**What it does:** Confirm destructive actions like thread deletion.

**Why it matters:** Prevents accidental data loss.

**How to implement:**

1. Create reusable `ConfirmDialog` component
2. Use for:
   - Thread deletion
   - Session clear
   - Quit with unsaved changes

---

### 25. Status Bar with Session Info

**What it does:** Persistent bar showing model, token count, session duration, etc.

**Why it matters:** Users need visibility into session state without executing commands.

**How to implement:**

1. Create `StatusBar` component
2. Display:
   - Current model
   - Token usage (input/output/total)
   - Session duration
   - Connection status
   - Active agent

---

## Implementation Roadmap

### Phase 1: Foundation (Weeks 1-2)

- Undo/Redo System (#1)
- Session Persistence (#2)
- Message Scrolling (#9)

### Phase 2: Core UX (Weeks 3-4)

- Markdown Rendering (#4)
- Slash Commands (#6)
- Tool Details Toggle (#10)

### Phase 3: Power Features (Weeks 5-6)

- File References (#5)
- Context Compaction (#3)
- Model Selection (#7)

### Phase 4: Polish (Weeks 7-8)

- Theming (#8)
- External Editor (#11)
- Keybinding Config (#14)

### Phase 5: Extras (Ongoing)

- All Priority 4 items based on user feedback

---

## Summary

| Priority     | Count | Focus                   |
| ------------ | ----- | ----------------------- |
| Critical     | 5     | Core safety & usability |
| High         | 5     | Productivity & workflow |
| Medium       | 6     | Power user needs        |
| Nice to Have | 9     | Polish & extensibility  |

The Remy Client has a solid foundation with real-time SSE, thread management, and approvals. The key gaps are around:

1. **Safety** - Undo/redo is essential for any AI coding tool
2. **Persistence** - Sessions must survive terminal close
3. **Readability** - Markdown/code rendering is critical for a coding tool
4. **Workflow** - File references, commands, and model switching streamline daily use
5. **Customization** - Themes, keybindings, and plugins for personalization
