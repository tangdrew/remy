# Web UI Audit & Improvement Plan

## Current State Assessment

### What's Working
- **shadcn/ui Configuration**: Properly configured (`components.json`, CSS variables, Tailwind v4)
- **LiveStore Integration**: Schema, events, materializers all set up correctly
- **SSE Connection**: Hub connection via `/api/events` proxy works
- **Basic Chat Flow**: AI SDK `useChat` integration with streaming support
- **Thread Hooks**: `useThreads()` with proper reactive queries

### Critical Issues

1. **Threads Not Showing**: The sidebar has `useThreads()` which queries LiveStore, but threads only appear when the SSE connection receives `thread.created` events. If threads exist in the database but no events have fired, they won't appear. This is a **sync issue** - we need initial data hydration.

2. **Only One shadcn Component Installed**: Only `button.tsx` exists in `src/components/ui/`. The rest of the UI uses raw HTML elements with manual Tailwind classes.

3. **Minimal Styling**: Components have basic structure but lack visual polish:
   - No proper spacing system
   - No consistent typography scale
   - Raw `<input>` instead of styled components
   - No visual hierarchy

4. **Empty Dashboard**: Root route just shows placeholder text - no useful content.

---

## Design Direction: Linear-Inspired

Target aesthetic based on Linear app:
- **Dark by default** with clean light mode
- **Minimal chrome** - content-focused
- **Subtle animations** - smooth transitions, not flashy
- **Monospace accents** for code/technical elements
- **Purple/violet accents** (Linear's signature)
- **High contrast** for readability
- **Dense but not cramped** - efficient use of space

---

## Implementation Plan

### Phase 1: Foundation (Priority: Critical)

#### 1.1 Install Essential shadcn Components
```bash
bunx shadcn@latest add card scroll-area separator avatar badge tooltip
bunx shadcn@latest add input textarea
bunx shadcn@latest add dialog dropdown-menu
bunx shadcn@latest add tabs skeleton
```

Components needed:
| Component | Purpose |
|-----------|---------|
| `card` | Thread cards, message containers |
| `scroll-area` | Thread list, message list scrolling |
| `separator` | Visual dividers |
| `avatar` | User/AI avatars |
| `badge` | Status indicators |
| `tooltip` | Hover hints |
| `input` | Search, settings |
| `textarea` | Chat input (multi-line) |
| `dialog` | Modals (settings, confirmations) |
| `dropdown-menu` | Thread actions, settings |
| `tabs` | Dashboard sections |
| `skeleton` | Loading states |

#### 1.2 Fix Thread Data Hydration
The LiveStore needs initial data from the hub. Options:
1. **REST endpoint**: Add `GET /clients/{id}/threads` to hub, fetch on mount
2. **Initial SSE payload**: Hub sends all threads on connection
3. **LiveStore sync**: Use proper sync backend

Recommended: Option 1 - Add a simple REST endpoint for initial data load.

```typescript
// In HubConnection.tsx or a new useInitialData hook
useEffect(() => {
  fetch(`/api/threads`)
    .then(res => res.json())
    .then(threads => {
      threads.forEach(thread => store.commit(events.threadCreated(thread)))
    })
}, [])
```

#### 1.3 Update Color Scheme for Linear Aesthetic
Update `src/styles.css` dark theme:
```css
.dark {
  --background: oklch(0.13 0.02 270);     /* Near black with blue tint */
  --foreground: oklch(0.95 0.01 270);     /* Off-white */
  --card: oklch(0.16 0.02 270);           /* Slightly lighter */
  --muted: oklch(0.22 0.02 270);          /* Subtle contrast */
  --primary: oklch(0.65 0.25 280);        /* Violet/purple */
  --primary-foreground: oklch(0.98 0 0);   /* White */
  --accent: oklch(0.55 0.2 280);          /* Darker violet */
  --border: oklch(0.25 0.02 270);         /* Subtle borders */
}
```

---

### Phase 2: Core Chat Experience (Priority: High)

#### 2.1 Redesign Sidebar
Current: Basic list with minimal styling
Target: Linear-style collapsible sidebar

Features:
- [ ] Collapsible sidebar (icon-only mode)
- [ ] Thread grouping (Today, Yesterday, This Week, Older)
- [ ] Thread search/filter
- [ ] Thread actions dropdown (rename, delete, archive)
- [ ] Active thread highlight with left border indicator
- [ ] Keyboard navigation (j/k to move, Enter to select)
- [ ] Thread preview (first message or summary)

File: `src/components/layout/Sidebar.tsx`

#### 2.2 Redesign Chat Input
Current: Single-line `<input>` with basic styling
Target: Linear/Claude-style composer

Features:
- [ ] Use shadcn `Textarea` (auto-resize)
- [ ] Shift+Enter for newlines, Enter to send
- [ ] Character/token count display
- [ ] Attachment button (future: file upload)
- [ ] Model selector dropdown (future)
- [ ] Subtle border animation on focus
- [ ] Keyboard shortcut hints

File: `src/components/chat/ChatInput.tsx`

#### 2.3 Redesign Message Display
Current: Basic bubbles with role-based colors
Target: Clean, readable message layout

Features:
- [ ] Avatar indicators (user icon, AI icon)
- [ ] Timestamp display (hover or inline)
- [ ] Markdown rendering (react-markdown + remark-gfm)
- [ ] Syntax highlighting for code (shiki or prism)
- [ ] Copy button for code blocks
- [ ] Message actions (copy, regenerate for AI messages)
- [ ] Thinking/reasoning collapse (for chain-of-thought)
- [ ] Smooth scroll to new messages

Files:
- `src/components/chat/MessageList.tsx`
- `src/components/chat/MessageParts.tsx`
- `src/components/tools/CodeBlock.tsx`

#### 2.4 Add Markdown Support
Install dependencies:
```bash
bun add react-markdown remark-gfm rehype-highlight
```

Create `src/components/chat/Markdown.tsx`:
```tsx
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from '../tools/CodeBlock'

export function Markdown({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code: ({ className, children }) => {
          const language = className?.replace('language-', '')
          return <CodeBlock language={language}>{children}</CodeBlock>
        }
      }}
    >
      {content}
    </ReactMarkdown>
  )
}
```

---

### Phase 3: Dashboard & Navigation (Priority: Medium)

#### 3.1 Redesign Dashboard
Current: Empty placeholder
Target: Useful landing page

Content:
- [ ] Quick actions: New Thread button (prominent)
- [ ] Recent threads list (last 5)
- [ ] Active workers status cards
- [ ] Quick stats (threads today, messages, etc.)
- [ ] Keyboard shortcuts reference

File: `src/routes/index.tsx`

#### 3.2 Improve Header
Current: Just "Remy" title
Target: Functional header bar

Features:
- [ ] Breadcrumb navigation (Home > Thread > ...)
- [ ] Theme toggle (dark/light)
- [ ] Settings dropdown
- [ ] Connection status indicator
- [ ] Search (global thread search - future)

File: `src/components/layout/Header.tsx`

#### 3.3 Add Settings Dialog
Create `src/components/Settings.tsx`:
- [ ] Theme selection
- [ ] Hub connection config (URL, client ID)
- [ ] Display preferences (compact mode, timestamps)

---

### Phase 4: Tool & Worker Integration (Priority: Medium)

#### 4.1 Improve Tool Approval UI
Current: Basic approve/deny buttons
Target: Contextual approval with preview

Features:
- [ ] Tool name and description display
- [ ] Input parameters preview (collapsible)
- [ ] Risk level indicator
- [ ] Quick approve shortcuts
- [ ] Diff preview for file edits

File: `src/components/tools/ToolApproval.tsx`

#### 4.2 Enhance Code/Diff Display
Current: Basic pre block with +/- colors
Target: Proper diff viewer

Features:
- [ ] Syntax highlighting
- [ ] Line numbers
- [ ] Unified/split view toggle
- [ ] Copy button
- [ ] File path header

Files:
- `src/components/tools/DiffView.tsx`
- `src/components/tools/CodeBlock.tsx`

#### 4.3 Improve Workers Page
Current: Basic status cards
Target: Operational dashboard

Features:
- [ ] Real-time status updates
- [ ] Tool capability display
- [ ] Worker logs/history
- [ ] Health indicators
- [ ] Manual reconnect/restart actions

File: `src/routes/workers/index.tsx`

---

### Phase 5: Polish & UX (Priority: Lower)

#### 5.1 Add Keyboard Navigation
Global shortcuts:
- `Cmd+K` - Command palette (future)
- `Cmd+N` - New thread
- `Cmd+/` - Show shortcuts
- `Escape` - Close dialogs
- `j/k` - Navigate thread list (when focused)

#### 5.2 Loading States
- [ ] Skeleton components for thread list
- [ ] Message loading indicators
- [ ] Connection status banner

#### 5.3 Error Handling
- [ ] Toast notifications for errors
- [ ] Retry mechanisms
- [ ] Offline indicator

#### 5.4 Animations
- [ ] Smooth transitions between views
- [ ] Message appear animation
- [ ] Sidebar collapse animation
- [ ] Button hover states

---

## File Structure After Changes

```
src/
├── components/
│   ├── chat/
│   │   ├── ChatInput.tsx      # Redesigned with Textarea
│   │   ├── ChatView.tsx       # Main chat container
│   │   ├── Markdown.tsx       # NEW: Markdown renderer
│   │   ├── MessageList.tsx    # Improved layout
│   │   ├── MessageParts.tsx   # Part-specific rendering
│   │   └── StreamingIndicator.tsx
│   ├── layout/
│   │   ├── Header.tsx         # Enhanced with nav
│   │   ├── Sidebar.tsx        # Collapsible with search
│   │   └── CommandPalette.tsx # NEW: Cmd+K menu
│   ├── tools/
│   │   ├── CodeBlock.tsx      # Syntax highlighting
│   │   ├── DiffView.tsx       # Enhanced diff
│   │   ├── FilePreview.tsx
│   │   ├── ToolApproval.tsx   # Improved UI
│   │   └── ToolProgress.tsx
│   ├── ui/                    # shadcn components
│   │   ├── avatar.tsx         # NEW
│   │   ├── badge.tsx          # NEW
│   │   ├── button.tsx
│   │   ├── card.tsx           # NEW
│   │   ├── dialog.tsx         # NEW
│   │   ├── dropdown-menu.tsx  # NEW
│   │   ├── input.tsx          # NEW
│   │   ├── scroll-area.tsx    # NEW
│   │   ├── separator.tsx      # NEW
│   │   ├── skeleton.tsx       # NEW
│   │   ├── tabs.tsx           # NEW
│   │   ├── textarea.tsx       # NEW
│   │   └── tooltip.tsx        # NEW
│   ├── HubConnection.tsx
│   ├── Settings.tsx           # NEW
│   └── WorkerCard.tsx
├── hooks/
│   ├── useHubEvents.ts
│   ├── useInitialData.ts      # NEW: Initial data fetch
│   ├── useKeyboard.ts         # NEW: Keyboard shortcuts
│   └── useThreads.ts
└── routes/
    ├── index.tsx              # Redesigned dashboard
    ├── threads.$threadId.tsx
    └── workers/index.tsx
```

---

## Dependencies to Add

```bash
# Markdown rendering
bun add react-markdown remark-gfm

# Syntax highlighting (pick one)
bun add shiki  # Recommended - same as VSCode
# OR
bun add prism-react-renderer

# Date formatting
bun add date-fns

# Keyboard shortcuts
bun add @tanstack/react-virtual  # For virtualized lists (optional)
```

---

## Priority Order

1. **Fix thread hydration** - Users need to see existing threads
2. **Install shadcn components** - Foundation for styling
3. **Update color scheme** - Set the visual direction
4. **Redesign chat input** - Core interaction
5. **Add markdown rendering** - Essential for AI responses
6. **Redesign sidebar** - Navigation improvement
7. **Improve dashboard** - Landing experience
8. **Polish & animations** - Final touches

---

## Success Metrics

- [ ] Threads load and display on page load
- [ ] Chat input supports multi-line with Shift+Enter
- [ ] Markdown renders properly in messages
- [ ] Code blocks have syntax highlighting
- [ ] Sidebar is navigable with keyboard
- [ ] Dark theme looks polished and Linear-like
- [ ] Loading states prevent blank screens
- [ ] Error states are user-friendly

---

## Notes

- Keep bundle size in mind - lazy load syntax highlighter
- Test on both light and dark themes
- Mobile responsiveness is secondary but should not break
- Accessibility: proper focus management, ARIA labels
- Performance: virtualize long message lists if needed
