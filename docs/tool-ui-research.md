# Tool Call/Response UI Research

Research findings for improving the tool call and response UI in chat threads, with inspiration from ChatGPT, Claude.ai, and OpenCode.

## Executive Summary

The current Remy implementation uses basic collapsible JSON for tool calls. Research across three leading AI interfaces reveals a key insight: **MessagePart.tsx already has `toolCallRenderer` and `toolResultRenderer` props - they're just not being used.** This isn't a rewrite; it's activating dormant infrastructure.

## Current Implementation

### Files Analyzed
- `packages/app/src/components/chat/MessagePart.tsx` - Main tool rendering
- `packages/app/src/components/chat/MessageBubble.tsx` - Message container
- `packages/app/src/components/chat/ToolUseCard.tsx` - Legacy (appears unused)

### Current State
- Generic JSON dumps via `JSON.stringify()` for all tool arguments and results
- Blue border for tool calls, green for success, red for errors
- Simple expand/collapse with ChevronRight/ChevronDown icons
- Binary loading states only (streaming or complete)
- `toolCallRenderer` and `toolResultRenderer` props exist but aren't wired up

---

## Research Findings

### ChatGPT Patterns

| Category | Pattern | Details |
|----------|---------|---------|
| **Visual Design** | Tool-specific icons | Different icons for web search, code, DALL-E |
| | Subtle color schemes | Not stark primary colors, muted tones |
| | Smooth animations | 200-300ms transitions |
| **Collapsible Behavior** | Smart auto-collapse | Collapses on success, stays open on error |
| | Rotating chevrons | Animated rotation on expand/collapse |
| | Clickable headers | Entire header is clickable, not just icon |
| **Tool-Specific Renderers** | Web search | Citations, source lists with favicons, progressive disclosure |
| | Code Interpreter | Syntax highlighting, execution status, file previews |
| | DALL-E | Prompt display, progress bars, image grids |
| **Progress States** | Multi-phase | "Thinking..." → "Calling..." → "Processing..." |
| | Streaming partial results | Shows output as it arrives |
| | Elapsed time | Timer for long operations |
| **Error Display** | User-friendly messages | Not raw JSON/stack traces |
| | Retry buttons | Actionable recovery |
| | Collapsible details | Technical info hidden by default |

### Claude.ai Patterns

| Category | Pattern | Details |
|----------|---------|---------|
| **Visual Design** | Dedicated Artifacts panel | Right-side panel, separation of concerns |
| | Version selector | Navigate between artifact versions |
| | Export controls | Download, copy, share buttons |
| **Collapsible Behavior** | Progressive disclosure | Summary → details on demand |
| | Auto-expand in panel | Artifacts open in dedicated space |
| | 15+ line threshold | Long content gets special treatment |
| **Tool-Specific Renderers** | Code artifacts | Syntax highlighting, line numbers |
| | HTML preview | Live rendering in iframe |
| | SVG rendering | Direct display |
| | React components | Live preview with hot reload |
| **Progress States** | Extended thinking timer | Shows elapsed time with expandable thought process |
| | Real-time streaming | Updates artifact panel as content arrives |
| | Smooth transitions | Animated state changes |
| **Error Display** | Contextual placement | Errors appear where relevant |
| | "Try fixing with Claude" | Auto-copies error for follow-up |
| | Non-blocking | Errors don't prevent continued use |

### OpenCode Patterns

| Category | Pattern | Details |
|----------|---------|---------|
| **Visual Design** | Terminal-first | Zero flicker, high performance |
| | Theme system | Consistent color palette |
| | Box drawing | Unicode borders for structure |
| **Collapsible Behavior** | Collapsed-by-default | Expand on demand |
| | Keyboard shortcuts | `e` to expand, `c` to collapse |
| | Context-aware expansion | Auto-expands errors |
| **Tool-Specific Renderers** | File read | Syntax highlighting, line numbers |
| | Bash output | ANSI color support, exit codes |
| | Grep results | File:line format, context lines |
| | Diff viewer | Side-by-side or unified diff |
| | Edit preview | Shows before/after |
| **Progress States** | Multi-agent indicators | Shows which agent is working |
| | Todo-driven workflow | Tracks task completion |
| | Streaming output | Real-time for long operations |
| **Error Display** | Undo/redo system | Recover from mistakes |
| | Permission guards | Confirms destructive actions |
| | Clear error messages | Actionable suggestions |

---

## Gap Analysis

### 22 Gaps Identified

#### Architecture Issues (Critical)
1. **Gap 1**: Single generic component instead of tool-specific renderers
2. **Gap 2**: No content-aware rendering (everything dumps to JSON)
3. **Gap 3**: Custom renderer infrastructure exists but isn't used
4. **Gap 4**: `ToolUseCard.tsx` appears to be unused legacy code

#### UX Gaps (High Priority)
5. **Gap 5**: Only binary loading states (no multi-phase progress)
6. **Gap 6**: No operation-specific status messages
7. **Gap 7**: Manual-only expand/collapse (no auto-collapse on success)
8. **Gap 8**: No elapsed time indicator for long operations
9. **Gap 9**: Raw error JSON instead of user-friendly messages
10. **Gap 10**: No retry buttons on errors

#### Developer Tool Gaps (Medium Priority)
11. **Gap 11**: No syntax highlighting for code
12. **Gap 12**: Generic JSON for bash output (no ANSI colors)
13. **Gap 13**: No exit code display for bash commands
14. **Gap 14**: No file operation visualization (diffs)
15. **Gap 15**: No grep result formatting (file:line)
16. **Gap 16**: No edit preview (before/after)

#### Visual Design Gaps (Lower Priority)
17. **Gap 17**: Stark primary colors instead of subtle tones
18. **Gap 18**: No tool-specific icons
19. **Gap 19**: No smooth animations/transitions
20. **Gap 20**: No rotating chevron animation
21. **Gap 21**: Clickable expand button only (not full header)
22. **Gap 22**: No visual hierarchy for nested content

---

## Recommendations

### Tier 1: Quick Wins (1-2 weeks, ~60% of value)

| Recommendation | Effort | Impact | Details |
|----------------|--------|--------|---------|
| **Activate existing renderers** | 2 days | High | Wire up `toolCallRenderer` and `toolResultRenderer` props that already exist |
| **Create BashOutputRenderer** | 2 days | High | Parse ANSI codes, show exit code, monospace font |
| **Create FileReadRenderer** | 2 days | High | Syntax highlighting with Shiki or Prism, line numbers |
| **Error message mapping** | 1 day | Medium | Map common errors to friendly messages |
| **Auto-collapse on success** | 0.5 days | Medium | Collapse tool results after successful completion |
| **Add 200ms transitions** | 0.5 days | Low | CSS transitions for expand/collapse |

### Tier 2: Medium-term (3-4 weeks, ~30% of value)

| Recommendation | Effort | Impact | Details |
|----------------|--------|--------|---------|
| **Multi-phase progress** | 3 days | High | "Calling X..." → "Processing..." → "Complete" |
| **GrepResultRenderer** | 2 days | Medium | file:line format, syntax highlighting, context lines |
| **DiffRenderer** | 3 days | Medium | Unified or side-by-side diff view for edits |
| **Tool-specific icons** | 1 day | Low | Different icons per tool type |
| **Elapsed time indicator** | 1 day | Low | Timer for operations > 2 seconds |
| **Retry button on errors** | 2 days | Medium | Re-run failed tool calls |

### Tier 3: Long-term Vision (6+ weeks, ~10% of value)

| Recommendation | Effort | Impact | Details |
|----------------|--------|--------|---------|
| **Dedicated results panel** | 2 weeks | High | Claude-style right panel for artifacts |
| **Keyboard shortcuts** | 1 week | Medium | `e`/`c` for expand/collapse, `r` for retry |
| **Undo/redo system** | 2 weeks | Medium | Recover from mistakes |
| **Multi-agent orchestration UI** | 3 weeks | Medium | Show parallel agent progress |
| **Live HTML/React preview** | 2 weeks | Low | Render web content inline |

---

## Implementation Roadmap

### Sprint 1: Foundation (Week 1-2)
```
1. Wire up toolCallRenderer/toolResultRenderer props
2. Create tool renderer registry pattern
3. Implement BashOutputRenderer
4. Implement FileReadRenderer
5. Add auto-collapse behavior
```

### Sprint 2: Developer Tools (Week 3-4)
```
1. Add syntax highlighting library (Shiki recommended)
2. Implement GrepResultRenderer
3. Implement DiffRenderer
4. Add ANSI color parsing
5. Show exit codes for bash
```

### Sprint 3: Polish (Week 5-6)
```
1. Multi-phase progress indicators
2. Error message mapping
3. Tool-specific icons
4. CSS transitions
5. Elapsed time indicator
```

### Sprint 4+: Advanced (Week 7+)
```
1. Dedicated results panel
2. Keyboard shortcuts
3. Retry functionality
4. Version navigation
```

---

## Technical Architecture

### Recommended Pattern: Tool Renderer Registry

```typescript
// Tool renderer registry
const toolRenderers: Record<string, ToolRenderer> = {
  'mcp_bash': BashOutputRenderer,
  'mcp_read': FileReadRenderer,
  'mcp_grep': GrepResultRenderer,
  'mcp_edit': DiffRenderer,
  'mcp_write': FileWriteRenderer,
  // ... etc
};

// Usage in MessagePart.tsx
const Renderer = toolRenderers[toolName] || DefaultToolRenderer;
return <Renderer args={args} result={result} status={status} />;
```

### Component Structure

```
components/chat/
  MessagePart.tsx          # Main dispatcher
  tool-renderers/
    index.ts               # Registry
    BashOutputRenderer.tsx
    FileReadRenderer.tsx
    GrepResultRenderer.tsx
    DiffRenderer.tsx
    DefaultToolRenderer.tsx
```

---

## Anti-Patterns to Avoid

1. **Don't rewrite everything** - Activate existing infrastructure first
2. **Don't add artifact panel early** - High effort, low initial value
3. **Don't use stark colors** - Follow ChatGPT's muted palette
4. **Don't show raw JSON by default** - Always provide human-readable format
5. **Don't block on errors** - Allow continued interaction

---

## Success Metrics

### Quantitative
- Tool result comprehension time (target: <3 seconds)
- Error recovery rate (target: >80% self-service)
- UI interaction latency (target: <100ms)

### Qualitative
- User feedback on tool output clarity
- Developer satisfaction with bash/file output
- Reduced support requests about "what did the AI do?"

---

## References

- ChatGPT: https://chat.openai.com
- Claude.ai: https://claude.ai
- OpenCode: https://github.com/anthropics/claude-code
- Shiki (syntax highlighting): https://shiki.style
- ansi-to-html: https://www.npmjs.com/package/ansi-to-html
