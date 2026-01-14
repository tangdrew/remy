# AI Assistant Implementation Plan

**Document Type:** Implementation Roadmap  
**Based On:** AI Assistant UI/UX Proposal (January 12, 2026)  
**Author:** SwiftDusk  
**Date:** January 12, 2026  
**Status:** In Progress  
**Last Updated:** January 13, 2026  

> **📍 Implementation Scope:** This plan targets the **`packages/app`** package in the Remy monorepo. All path references should be interpreted relative to `packages/app/` unless otherwise noted.

---

## Progress Summary

| Phase | Status | Completion |
|-------|--------|------------|
| **Phase 1: Foundation** | ✅ Complete | 100% |
| **Phase 2: Core Surfaces** | ✅ Complete | 100% |
| **Phase 3: Polish** | 🔄 Partial | 50% |
| **Phase 4: Production** | 🔄 Partial | 35% |

### What's Complete

#### Phase 1: Foundation ✅
| Milestone | Status | Files Created |
|-----------|--------|---------------|
| Design System | ✅ | `src/styles.css` (oklch colors, shimmer animation) |
| Theme Provider | ✅ | `src/components/ThemeProvider.tsx` (next-themes) |
| Layout Shell | ✅ | `src/components/layout/AppLayout.tsx`, `TopBar.tsx`, `AppSidebar.tsx`, `MainContent.tsx` |
| Sidebar State | ✅ | `src/hooks/use-sidebar-state.ts` (LocalStorage persistence) |
| Base Routes | ✅ | `/chat`, `/tasks`, `/habits`, `/files`, `/settings` |

#### Phase 2: Core Surfaces ✅
| Surface | UI Status | Data Status | Files |
|---------|-----------|-------------|-------|
| Chat | ✅ Complete | ✅ Zero Sync (queries) | `src/components/chat/` (7 components), `src/routes/chat/` |
| Tasks | ✅ Complete | ✅ Zero Sync (queries) + HTTP (mutations) | `src/components/tasks/` (7 components), `src/routes/tasks/` |
| Habits | ✅ Complete | ✅ Fully Zero Sync | `src/components/habits/` (5 components), `src/routes/habits/` |

**Chat Components:**
- `ThreadCard.tsx`, `ThreadList.tsx` - Thread listing
- `MessageBubble.tsx` - Role-based message styling  
- `ToolUseCard.tsx` - Tool call visualization (blue left border)
- `MessageInput.tsx` - Auto-resize textarea with send
- `StreamingIndicator.tsx` - Animated typing dots
- `ConversationView.tsx` - Full conversation wrapper

**Task Components:**
- `TaskBoard.tsx`, `TaskQuadrant.tsx` - Eisenhower matrix
- `TaskCard.tsx` - Draggable task with @dnd-kit
- `TaskList.tsx` - List view alternative
- `TaskDetailModal.tsx` - Full task editing
- `TaskInbox.tsx` - Uncategorized tasks
- `ViewSwitcher.tsx` - Board/List toggle

**Habit Components:**
- `HabitCard.tsx`, `HabitList.tsx` - Habit listing with check-in
- `ContributionChart.tsx` - D3.js GitHub-style heatmap
- `HabitDetailModal.tsx` - Stats and history
- `HabitCalendar.tsx` - Month view with checkmarks
- `src/lib/streak-utils.ts` - Streak calculation functions

#### Zero Sync Integration ✅ (Previously Priority 1)
| Component | Status | Implementation |
|-----------|--------|----------------|
| Schema Definitions | ✅ | `packages/hub/src/db/zero-schema.generated.ts` - all tables present |
| Zero Client Config | ✅ | `src/store/zero-init.tsx` - TanStack Router integration |
| Named Queries | ✅ | `packages/hub/src/db/zero-queries.ts` - threads, messages, tasks, habits |
| Server Handlers | ✅ | `packages/hub/src/api/zero.ts` - query and mutate handlers |

**Hook Integration Status:**
| Hook | Queries | Mutations | Notes |
|------|---------|-----------|-------|
| `use-threads.ts` | ✅ Zero | ⚠️ Placeholder | Mutators need implementation |
| `use-tasks.ts` | ✅ Zero | ✅ HTTP API | Uses fetch() to Hub REST endpoints |
| `use-habits.ts` | ✅ Zero | ✅ Zero | Fully integrated with Zero mutators |

**Mutator Status:**
| Domain | Create | Update | Delete | Notes |
|--------|--------|--------|--------|-------|
| habits | ✅ | ✅ | ✅ | Fully implemented |
| habitEntries | ✅ (upsert) | ✅ | ✅ | Fully implemented |
| messages | ✅ (send) | - | - | Creates user + assistant pair |
| threads | ⏳ | ⏳ | ⏳ | Not implemented - hooks show TODOs |
| tasks | - | - | - | Uses HTTP API instead |

#### Phase 3: Polish 🔄 (Partial)
| Item | Status | Notes |
|------|--------|-------|
| Command Palette | ✅ | `src/components/CommandPalette.tsx` (Cmd+K with cmdk) |
| Keyboard Shortcuts | ✅ | `src/hooks/use-keyboard-shortcuts.ts` |
| Empty States | ✅ | `src/components/EmptyState.tsx` |
| Skeleton Loaders | ✅ | `src/components/Skeleton.tsx` (shimmer animation) |
| Basic Filtering | ✅ | Thread status, task quadrant, habit date range filtering in hooks |
| Advanced Filter UI | ⏳ | No filter dropdowns/panels in views |
| Export | ⏳ | Not started |
| Virtualization | ⏳ | Not started (`@tanstack/react-virtual` not installed) |

#### Phase 4: Production 🔄 (Partial)
| Item | Status | Notes |
|------|--------|-------|
| Mobile Hook | ✅ | `src/hooks/use-mobile.ts` (768px breakpoint) |
| Responsive Layouts | ✅ | Tailwind responsive classes throughout (`md:`, `lg:`) |
| Mobile Sidebar | ✅ | Sheet-based drawer for mobile |
| ARIA Labels | ✅ | shadcn/ui provides foundation (`aria-label`, roles) |
| Focus Indicators | ✅ | `focus-visible:ring-*` styles throughout |
| Screen Reader Support | ✅ | `sr-only` classes, proper roles |
| Docker Setup | ✅ | `docker-compose.yml` for Zero Cache |
| Skip Links | ⏳ | Not implemented |
| Error Boundaries | ⏳ | Not implemented |
| CI/CD Pipeline | ⏳ | Not implemented |
| Production Logging | ⏳ | Basic only, no Sentry/monitoring |

### What's Remaining

#### 🟡 Priority 1: Thread & Task Mutators
Thread mutations (create, archive, delete) are placeholders. Tasks use HTTP instead of Zero.

**Thread mutators needed in `packages/hub/src/db/zero-mutators.ts`:**
- `threads.create`
- `threads.update` (for archive/unarchive)
- `threads.delete`

#### 🟡 Priority 2: Phase 3 Remaining Items
- Advanced filter UI (dropdowns, filter panels, saved presets)
- Export functionality (JSON, Markdown)
- Performance optimization with `@tanstack/react-virtual`

#### 🟡 Priority 3: Phase 4 Remaining Items
- Skip-to-main-content link
- Error boundaries with fallback UI
- CI/CD pipeline (GitHub Actions)
- Production error tracking (Sentry)
- Health check endpoints

---

## Executive Summary

This document provides a detailed phased roadmap for implementing the Remy AI assistant interface as outlined in the UI/UX proposal. The implementation is divided into 4 major phases over 7+ weeks, with clear milestones, deliverables, dependencies, and risk mitigation strategies.

**Technology Stack:**
- **Framework:** TanStack Start (React 19 + TanStack Router)
- **Styling:** Tailwind CSS v4 + shadcn/ui
- **State Management:** Zero Sync (Durable Streams)
- **Visualization:** D3.js (charts), Shiki (code highlighting)

**Key Success Metrics:**
- Time to Interactive < 2s
- First Contentful Paint < 1s
- WCAG AA accessibility compliance
- 60fps animation performance

---

## Table of Contents

1. [Phase Overview](#phase-overview)
2. [Phase 1: Foundation](#phase-1-foundation-weeks-1-2)
3. [Phase 2: Core Surfaces](#phase-2-core-surfaces-weeks-3-4)
4. [Phase 3: Polish & Enhancement](#phase-3-polish--enhancement-weeks-5-6)
5. [Phase 4: Advanced Features](#phase-4-advanced-features-week-7)
6. [Risk Management](#risk-management)
7. [Testing Strategy](#testing-strategy)
8. [Deployment & Rollout](#deployment--rollout)
9. [Post-Launch](#post-launch)

---

## Phase Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│  Phase 1: Foundation (Weeks 1-2)                                    │
│  ├─ Design System Setup                                             │
│  ├─ Base Components                                                 │
│  └─ Application Shell                                               │
│                                                                     │
│  Phase 2: Core Surfaces (Weeks 3-4)                                 │
│  ├─ Chat Interface                                                  │
│  ├─ Task Management                                                 │
│  └─ Habit Tracking                                                  │
│                                                                     │
│  Phase 3: Polish & Enhancement (Weeks 5-6)                          │
│  ├─ Advanced Features                                               │
│  ├─ Micro-interactions                                              │
│  └─ Performance Optimization                                        │
│                                                                     │
│  Phase 4: Advanced Features (Week 7+)                               │
│  ├─ Mobile Responsive                                               │
│  ├─ Accessibility Audit                                             │
│  └─ Production Readiness                                            │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Phase 1: Foundation (Weeks 1-2) ✅ COMPLETE

**Objective:** Establish design system, base component library, and application shell.

**Status:** ✅ Complete (January 13, 2026)

### Milestone 1.1: Design System Setup (Days 1-3) ✅

#### Deliverables
- [x] Tailwind CSS v4 theme configuration
  - Color tokens (light/dark mode) - using oklch color space
  - Typography scale
  - Spacing/layout system
  - Border radius values
  - Shadow definitions
  - Animation/transition tokens (shimmer added)
- [x] CSS variables in `styles.css`
- [x] Theme provider component (`src/components/ThemeProvider.tsx`) - uses next-themes
- [ ] Documentation: Design tokens reference (deferred)

#### Tasks
1. **Configure Tailwind theme** (`packages/app/tailwind.config.ts`)
   ```typescript
   // Define color system from proposal
   colors: {
     background: 'hsl(var(--background))',
     surface: 'hsl(var(--surface))',
     // ... (see proposal section: Theming & Visual Design)
   }
   ```

2. **Create CSS variables** (`packages/app/app/globals.css`)
   - Light mode colors
   - Dark mode colors (`.dark` class)
   - Semantic color mappings

3. **Set up theme provider**
   - Context for theme state
   - LocalStorage persistence
   - System preference detection

#### Dependencies
- ✅ Tailwind CSS v4 installed
- ✅ shadcn/ui configured (New York style, slate)

#### Success Criteria
- [ ] Theme toggles between light/dark without flicker
- [ ] All color tokens accessible via Tailwind classes
- [ ] Typography scale matches proposal spec

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Tailwind v4 breaking changes | High | Review migration guide, test incrementally |
| Color contrast issues | Medium | Use contrast checker tool (WCAG AA minimum) |

---

### Milestone 1.2: Base Component Library (Days 4-7)

#### Deliverables
- [ ] shadcn components installed & styled:
  - `Button` (5 variants)
  - `Card` (header/content/footer)
  - `Badge` (4 variants)
  - `Input` (with validation states)
  - `Textarea` (auto-resize)
  - `Select` (dropdown)
  - `Checkbox`
  - `Separator`
  - `Avatar`
  - `Tooltip`
  - `ScrollArea`
  - `Popover`
- [ ] Component documentation (Storybook or local dev page)
- [ ] Unit tests for interactive components

#### Tasks
1. **Install shadcn components**
   ```bash
   npx shadcn-ui@latest add button card badge input textarea
   npx shadcn-ui@latest add select checkbox separator avatar
   npx shadcn-ui@latest add tooltip scroll-area popover
   ```

2. **Customize component styles**
   - Apply theme colors
   - Adjust border radius (subtle, modern)
   - Add hover/focus states

3. **Create component showcase**
   - Dev route: `packages/app/app/routes/dev/components`
   - Display all variants
   - Interactive examples

4. **Write unit tests**
   - Button click handlers
   - Input validation
   - Checkbox toggle

#### Dependencies
- ✅ Milestone 1.1 complete (theme system)
- ✅ Radix UI primitives installed

#### Success Criteria
- [ ] All components render in light/dark mode
- [ ] Keyboard navigation works (tab order, focus indicators)
- [ ] Components match proposal design specs

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| shadcn component conflicts | Medium | Review existing components before installing |
| Accessibility gaps | High | Use Radix primitives (built-in a11y) |

---

### Milestone 1.3: Application Shell (Days 8-10)

#### Deliverables
- [ ] Top bar component (60px fixed)
- [ ] Left sidebar (240px, collapsible to 60px)
- [ ] Main content area (flexible)
- [ ] Right sidebar placeholder (320px, slide-in)
- [ ] Global search component
- [ ] User menu dropdown
- [ ] Responsive layout (desktop-first)

#### Tasks
1. **Create layout components**
   - `TopBar`: Logo, search, user avatar, settings
   - `Sidebar`: Primary navigation, thread list, "New" button
   - `MainContent`: Route outlet for pages
   - `RightSidebar`: Detail panel (context-dependent)

2. **Implement navigation**
   - TanStack Router integration
   - Routes: `packages/app/app/routes/chat`, `/tasks`, `/habits`, `/files`, `/settings`
   - Active link highlighting

3. **Add collapse behavior**
   - Sidebar collapse/expand toggle
   - Smooth transition (300ms)
   - LocalStorage persistence

4. **Global search**
   - Command palette (Cmd+K / Ctrl+K)
   - Search threads, tasks, habits
   - Keyboard navigation

#### Dependencies
- ✅ Milestone 1.2 complete (base components)
- ✅ TanStack Router configured

#### Success Criteria
- [ ] Navigation functional across all routes
- [ ] Sidebar collapse smooth, state persists
- [ ] Search opens with keyboard shortcut

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Layout shift during collapse | Medium | Use CSS transforms (GPU acceleration) |
| Search performance (large datasets) | High | Debounce input, limit results, virtualize list |

---

### Phase 1 Checkpoint

**Review Criteria:**
- [ ] Design system complete and documented
- [ ] Base components tested and functional
- [ ] Application shell navigable
- [ ] Performance: FCP < 1s, TTI < 2s

**Go/No-Go Decision:**
- Proceed if all P0 items complete
- Address accessibility gaps before Phase 2

---

## Phase 2: Core Surfaces (Weeks 3-4)

**Objective:** Implement primary user-facing surfaces (Chat, Tasks, Habits).

### Milestone 2.1: Chat Interface (Days 11-14)

#### Deliverables
- [ ] Thread list view (active/archived)
- [ ] Conversation view (message thread)
- [ ] Message input component (textarea + send)
- [ ] Message bubble component (user/assistant roles)
- [ ] Tool use card component (for AI tool calls)
- [ ] Thread CRUD operations (create, archive, delete)
- [ ] Streaming response indicator

#### Tasks
1. **Thread list view** (`packages/app/app/routes/chat`)
   - Fetch threads from Zero Sync
   - Render thread cards (title, preview, timestamp, status badge)
   - Filter: Active vs. Archived
   - Sort: Recent, Alphabetical

2. **Conversation view** (`packages/app/app/routes/chat/[threadId]`)
   - Fetch messages for thread
   - Render message bubbles (user/assistant)
   - Display tool use cards (bordered, distinct)
   - Auto-scroll to bottom on new message

3. **Message input**
   - Auto-resize textarea
   - Send on Enter (Shift+Enter for newline)
   - Attachment button (file upload)
   - Character count (optional)

4. **Streaming responses**
   - Display typing indicator while streaming
   - Append chunks to message bubble
   - Smooth scroll as content arrives

5. **Tool use visualization**
   - Custom `ToolUseCard` component
   - Blue border-left accent
   - Show tool name, parameters (collapsed by default)
   - Expand/collapse details

#### Dependencies
- ✅ Phase 1 complete (layout shell)
- Zero Sync schema for threads/messages
- Backend API for message streaming

#### Success Criteria
- [ ] Thread list loads in < 200ms
- [ ] Messages render with proper role styling
- [ ] Streaming responses smooth (no jank)
- [ ] Tool calls visually distinct

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Streaming performance issues | High | Use React 18 Suspense, optimize re-renders |
| Large message history (1000+ msgs) | High | Virtualize message list, paginate history |
| Markdown rendering slow | Medium | Use `react-markdown` with memoization |

---

### Milestone 2.2: Task Management (Days 15-18)

#### Deliverables
- [ ] Eisenhower matrix board view (4 quadrants)
- [ ] Task list view (filterable, sortable)
- [ ] Task card component (draggable)
- [ ] Task detail modal
- [ ] Task CRUD operations
- [ ] Drag-and-drop between quadrants
- [ ] Inbox for uncategorized tasks

#### Tasks
1. **Board view** (`packages/app/app/routes/tasks`)
   - 4 quadrants: Do First, Schedule, Delegate, Delete
   - Render task cards in each quadrant
   - Drag-and-drop using `@dnd-kit`
   - Update task priority/urgency on drop

2. **List view** (`packages/app/app/routes/tasks?view=list`)
   - Table or list of tasks
   - Columns: Checkbox, Title, Priority, Due Date, Tags
   - Filter by status, priority, tags
   - Sort by due date, priority, created date

3. **Task card component**
   - Title, description preview
   - Priority indicator (colored dot)
   - Due date badge
   - Agent-actionable badge (if applicable)
   - Hover: Quick actions (edit, delete)

4. **Task detail modal**
   - Full description (markdown)
   - Due date picker
   - Priority selector
   - Tag input
   - Assign to thread (link to chat)

5. **Inbox**
   - New tasks default to inbox
   - Prompt user to categorize
   - Badge count on primary nav

#### Dependencies
- ✅ Phase 1 complete (layout shell)
- Zero Sync schema for tasks
- `@dnd-kit` library installed

#### Success Criteria
- [ ] Drag-and-drop smooth (60fps)
- [ ] Task updates persist immediately
- [ ] Filters/sorts work without lag

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Drag-and-drop performance | High | Use `@dnd-kit/core` (GPU-accelerated) |
| Complex filter logic | Medium | Build filter engine incrementally, test edge cases |
| Task sync conflicts | High | Implement optimistic updates with rollback |

---

### Milestone 2.3: Habit Tracking (Days 19-22)

#### Deliverables
- [ ] Active habits list view
- [ ] Habit check-in component (checkbox/number input)
- [ ] Contribution chart (GitHub-style heatmap)
- [ ] Habit detail modal (stats, history)
- [ ] Habit CRUD operations
- [ ] Streak calculation

#### Tasks
1. **Habits list view** (`packages/app/app/routes/habits`)
   - Render active habits for today
   - Checkbox for boolean habits
   - Number input for quantity habits (e.g., minutes)
   - Display current streak (fire emoji + count)

2. **Contribution chart**
   - D3.js heatmap (last 365 days)
   - Color intensity based on completion rate
   - Tooltip on hover (date, count)
   - Smooth fade-in animation

3. **Habit detail modal**
   - Overview stats: Current streak, longest streak, completion rate
   - Month calendar (checkmarks for completed days)
   - Log entry form (date picker, notes)

4. **Check-in logic**
   - Optimistic update (instant UI feedback)
   - Background sync to Zero Sync
   - Recalculate streak on check-in

5. **Streak calculation**
   - Count consecutive days with completions
   - Handle timezone correctly
   - Display fire emoji + count

#### Dependencies
- ✅ Phase 1 complete (layout shell)
- Zero Sync schema for habits
- D3.js installed

#### Success Criteria
- [ ] Check-in feels instant (< 100ms perceived)
- [ ] Contribution chart renders in < 500ms
- [ ] Streak calculation accurate

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| D3.js learning curve | Medium | Start with simple heatmap, iterate on polish |
| Timezone edge cases | High | Use date-fns with explicit timezone, write tests |
| Performance with 100+ habits | Medium | Virtualize list, lazy load charts |

---

### Phase 2 Checkpoint

**Review Criteria:**
- [ ] All core surfaces functional
- [ ] Data persists correctly via Zero Sync
- [ ] User can complete primary workflows (chat, task, habit)

**Go/No-Go Decision:**
- Proceed if P0 features work end-to-end
- Document known bugs, prioritize fixes

---

## Phase 3: Polish & Enhancement (Weeks 5-6)

**Objective:** Refine UI with advanced features, micro-interactions, and performance optimization.

### Milestone 3.1: Advanced Features (Days 23-26)

#### Deliverables
- [ ] Global search (Cmd+K command palette)
- [ ] Filters & sorting for all views
- [ ] Archive/unarchive functionality
- [ ] Export threads/tasks (JSON, Markdown)
- [ ] Dark mode refinement
- [ ] Keyboard shortcuts

#### Tasks
1. **Command palette** (global search)
   - Shortcut: Cmd+K / Ctrl+K
   - Search across threads, tasks, habits
   - Fuzzy matching (use `fuse.js`)
   - Keyboard navigation (arrow keys, Enter)

2. **Advanced filters**
   - Multi-select filters (tags, status, priority)
   - Date range picker
   - Saved filter presets

3. **Archive system**
   - Archive threads/tasks/habits
   - Separate archived view
   - Restore from archive

4. **Export functionality**
   - Export thread as Markdown
   - Export tasks as JSON/CSV
   - Export habit data for analysis

5. **Keyboard shortcuts**
   - `n`: New thread/task/habit
   - `?`: Show shortcuts modal
   - `Esc`: Close modal/panel
   - `/`: Focus search

#### Dependencies
- ✅ Phase 2 complete (core surfaces)
- `fuse.js` for fuzzy search

#### Success Criteria
- [ ] Command palette opens in < 100ms
- [ ] Search returns results in < 200ms
- [ ] Keyboard shortcuts intuitive, discoverable

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Search performance (large dataset) | High | Index data, debounce input, limit results |
| Shortcut conflicts | Medium | Use standard patterns (Linear, GitHub) |

---

### Milestone 3.2: Micro-interactions & Animation (Days 27-30)

#### Deliverables
- [ ] Hover states for all interactive elements
- [ ] Smooth transitions (panel open/close)
- [ ] Loading skeletons (thread list, task list)
- [ ] Toast notifications (success, error)
- [ ] Empty states (no threads, no tasks)
- [ ] Optimistic updates (task check, habit log)

#### Tasks
1. **Hover states**
   - Cards: Subtle shadow lift
   - Buttons: Background color shift
   - Links: Underline animation

2. **Transitions**
   - Sidebar collapse: 300ms ease-in-out
   - Modal open: Fade + scale animation
   - Right sidebar: Slide from right

3. **Loading skeletons**
   - Shimmer effect (gradient animation)
   - Placeholder cards (thread, task, habit)

4. **Toast system**
   - Position: Bottom-right
   - Auto-dismiss (5s)
   - Action button (undo, dismiss)

5. **Empty states**
   - Icon, title, description, CTA button
   - Friendly messaging (not "No data")

6. **Optimistic updates**
   - Task completion checkbox
   - Habit check-in
   - Rollback on error

#### Dependencies
- ✅ Phase 2 complete (core surfaces)
- Toast library (e.g., `sonner`)

#### Success Criteria
- [ ] Animations smooth (60fps)
- [ ] Loading states feel responsive
- [ ] Users understand empty states

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Animation jank | Medium | Use CSS transforms (GPU), test on low-end devices |
| Over-animation | Low | Respect `prefers-reduced-motion` |

---

### Milestone 3.3: Performance Optimization (Days 31-34)

#### Deliverables
- [ ] Code splitting (route-based)
- [ ] Lazy loading (images, charts)
- [ ] Virtualized lists (1000+ items)
- [ ] Memoization (expensive components)
- [ ] Bundle size optimization
- [ ] Lighthouse audit (95+ score)

#### Tasks
1. **Code splitting**
   - TanStack Router lazy routes
   - Dynamic imports for heavy components (D3.js)

2. **Lazy loading**
   - Images: `loading="lazy"`
   - Charts: Load on viewport enter

3. **Virtualization**
   - Message list (1000+ messages)
   - Task list (500+ tasks)
   - Use `@tanstack/react-virtual`

4. **Memoization**
   - Expensive calculations (streak, stats)
   - `React.memo` for pure components
   - `useMemo` for derived data

5. **Bundle optimization**
   - Tree-shaking unused imports
   - Remove console logs (production)
   - Minify CSS

6. **Lighthouse audit**
   - Run on dev build
   - Target: 95+ performance, 100 accessibility

#### Dependencies
- ✅ Phase 2 complete (core surfaces)
- `@tanstack/react-virtual` installed

#### Success Criteria
- [ ] TTI < 2s (production build)
- [ ] FCP < 1s
- [ ] Bundle size < 500kb (gzipped)

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Over-optimization (diminishing returns) | Low | Profile first, optimize bottlenecks only |
| Virtualization bugs | Medium | Test edge cases (scroll jump, item height) |

---

### Phase 3 Checkpoint

**Review Criteria:**
- [ ] Advanced features tested by users
- [ ] Performance targets met
- [ ] Animations smooth, not distracting

**Go/No-Go Decision:**
- Proceed if Lighthouse score > 90
- Address critical bugs before Phase 4

---

## Phase 4: Advanced Features (Week 7+)

**Objective:** Mobile responsiveness, accessibility audit, production readiness.

### Milestone 4.1: Mobile Responsive (Days 35-38)

#### Deliverables
- [ ] Mobile-optimized layouts (< 768px)
- [ ] Touch-friendly interactions
- [ ] Bottom navigation (mobile)
- [ ] Swipe gestures (archive thread)
- [ ] Mobile keyboard handling

#### Tasks
1. **Responsive layouts**
   - Sidebar: Overlay on mobile (hamburger menu)
   - Top bar: Compact logo, hamburger icon
   - Cards: Full-width on mobile

2. **Touch interactions**
   - Larger tap targets (min 44x44px)
   - Swipe to archive (thread, task)
   - Pull-to-refresh (optional)

3. **Bottom navigation**
   - Fixed bottom bar (mobile)
   - Icons + labels for primary sections

4. **Keyboard handling**
   - Input focus: Auto-scroll to visible
   - Dismiss keyboard on scroll

#### Dependencies
- ✅ Phase 3 complete (desktop polished)

#### Success Criteria
- [ ] All workflows functional on mobile
- [ ] No horizontal scroll
- [ ] Touch targets meet Apple HIG (44x44px)

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Mobile performance lag | High | Test on mid-range Android devices |
| Complex gestures confusing | Medium | Provide visual hints (first-time user) |

---

### Milestone 4.2: Accessibility Audit (Days 39-42)

#### Deliverables
- [ ] Keyboard navigation audit
- [ ] Screen reader testing (VoiceOver, NVDA)
- [ ] Color contrast fixes (WCAG AA)
- [ ] Focus management (modals, panels)
- [ ] ARIA labels/live regions
- [ ] Accessibility documentation

#### Tasks
1. **Keyboard navigation**
   - Test tab order (logical flow)
   - Visible focus indicators
   - Shortcuts listed in help modal

2. **Screen reader testing**
   - VoiceOver (macOS/iOS)
   - NVDA (Windows)
   - Ensure all interactive elements labeled

3. **Color contrast**
   - Use contrast checker (4.5:1 minimum)
   - Fix low-contrast text

4. **Focus management**
   - Trap focus in modals
   - Return focus on close
   - Skip links ("Skip to main content")

5. **ARIA**
   - `aria-label` for icon buttons
   - `aria-live` for toast notifications
   - `role="status"` for loading states

#### Dependencies
- ✅ Phase 3 complete (desktop polished)

#### Success Criteria
- [ ] WCAG AA compliance (automated tools)
- [ ] Manual testing passes with screen reader
- [ ] No keyboard traps

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Radix UI a11y gaps | Low | Radix has built-in a11y, verify edge cases |
| Complex focus logic | Medium | Test with real users (keyboard-only) |

---

### Milestone 4.3: Production Readiness (Days 43-45)

#### Deliverables
- [ ] Error boundaries (graceful failure)
- [ ] Logging & monitoring setup
- [ ] Analytics integration (optional)
- [ ] Security audit (XSS, CSRF)
- [ ] Environment configuration (dev, staging, prod)
- [ ] Deployment pipeline

#### Tasks
1. **Error boundaries**
   - Catch React errors
   - Show fallback UI
   - Log errors to service (Sentry)

2. **Logging**
   - Client-side error logging
   - Performance metrics (Web Vitals)

3. **Analytics** (optional)
   - Track user flows
   - Feature usage metrics

4. **Security**
   - Sanitize user input (XSS)
   - CSRF protection
   - Content Security Policy (CSP)

5. **Deployment**
   - CI/CD pipeline (GitHub Actions)
   - Staging environment
   - Production build

#### Dependencies
- ✅ All phases complete

#### Success Criteria
- [ ] Zero production errors (week 1)
- [ ] Deployment automated
- [ ] Monitoring active

#### Risk Mitigation
| Risk | Impact | Mitigation |
|------|--------|------------|
| Critical bug in production | High | Rollback plan, staging environment |
| Security vulnerability | High | Third-party audit, dependency updates |

---

### Phase 4 Checkpoint

**Review Criteria:**
- [ ] Mobile app functional
- [ ] Accessibility compliant
- [ ] Production-ready

**Go/No-Go Decision:**
- Launch if all P0 items complete
- Monitor closely first week

---

## Risk Management

### High-Priority Risks

| Risk | Probability | Impact | Mitigation | Owner |
|------|-------------|--------|------------|-------|
| **Zero Sync schema changes** | High | High | Define schema early, version migrations | Backend Team |
| **TanStack Start breaking changes** | Medium | High | Pin versions, review changelogs | Frontend Team |
| **Performance regression** | Medium | High | Continuous profiling, Lighthouse CI | Frontend Team |
| **Accessibility non-compliance** | Low | High | Audit early (Phase 1), use Radix primitives | Design Team |
| **Security vulnerability (XSS)** | Low | Critical | Sanitize inputs, CSP headers, audit | Security Team |

### Medium-Priority Risks

| Risk | Probability | Impact | Mitigation | Owner |
|------|-------------|--------|------------|-------|
| **D3.js learning curve** | Medium | Medium | Allocate extra time, use examples | Frontend Team |
| **Mobile performance issues** | Medium | Medium | Test on real devices early | QA Team |
| **Keyboard shortcut conflicts** | Low | Medium | Follow industry standards | Design Team |
| **Dark mode color issues** | Medium | Medium | Test with design tokens early | Design Team |

### Contingency Plans

**If Phase 1 delayed (> 2 weeks):**
- Reduce component library scope (drop non-critical components)
- Push dark mode refinement to Phase 3

**If Phase 2 delayed (> 4 weeks):**
- Launch with Chat only (defer Tasks, Habits)
- Fast-follow releases for remaining surfaces

**If Phase 3 delayed (> 6 weeks):**
- Launch with minimal polish (no animations, basic filters)
- Iterate post-launch

**If critical bug found in production:**
- Rollback to previous version
- Hotfix branch, expedited review
- Post-mortem within 24 hours

---

## Testing Strategy

### Unit Tests
**Tools:** Vitest, React Testing Library  
**Coverage Target:** 80%

**Test Suites:**
- Component rendering (snapshots)
- User interactions (click, type, submit)
- State management (hooks, context)
- Utility functions (date formatting, validation)

### Integration Tests
**Tools:** Playwright, Testing Library  
**Coverage Target:** Key user flows

**Test Scenarios:**
- Create new thread, send message
- Create task, move between quadrants
- Log habit, view streak

### End-to-End Tests
**Tools:** Playwright  
**Coverage Target:** Critical paths

**Test Scenarios:**
- Full user journey: Login → Chat → Create task → Log habit
- Error states: Network failure, invalid input
- Cross-browser: Chrome, Firefox, Safari

### Accessibility Tests
**Tools:** axe-core, Pa11y, manual testing  

**Test Scenarios:**
- Keyboard navigation (tab order)
- Screen reader (VoiceOver, NVDA)
- Color contrast (automated)

### Performance Tests
**Tools:** Lighthouse CI, WebPageTest  

**Metrics:**
- Time to Interactive (< 2s)
- First Contentful Paint (< 1s)
- Cumulative Layout Shift (< 0.1)
- Frame rate (60fps during animations)

### Visual Regression Tests
**Tools:** Percy, Chromatic  

**Coverage:**
- Component library (all variants)
- Key surfaces (light/dark mode)
- Responsive breakpoints

---

## Deployment & Rollout

### Environments

| Environment | Purpose | URL | Deploy Trigger |
|-------------|---------|-----|----------------|
| **Development** | Local development | `localhost:3000` | Manual (`npm run dev`) |
| **Staging** | QA testing | `staging.remy.app` | Push to `develop` branch |
| **Production** | Live app | `remy.app` | Merge to `main` branch |

### Deployment Pipeline

```
┌─────────────────────────────────────────────────────────────────────┐
│  1. Commit to `develop`                                             │
│     └─> Trigger CI (GitHub Actions)                                 │
│         ├─ Run unit tests                                           │
│         ├─ Run linters (ESLint, Prettier)                           │
│         ├─ Build production bundle                                  │
│         └─ Deploy to Staging                                        │
│                                                                     │
│  2. QA Testing on Staging                                           │
│     └─> Manual testing, automated E2E tests                         │
│                                                                     │
│  3. Merge to `main` (PR required)                                   │
│     └─> Trigger production deployment                               │
│         ├─ Run full test suite                                      │
│         ├─ Build optimized bundle                                   │
│         ├─ Deploy to Production                                     │
│         └─> Monitor (first 24 hours)                                │
└─────────────────────────────────────────────────────────────────────┘
```

### Rollout Strategy

**Phase 1-2:** Internal alpha (team only)  
**Phase 3:** Closed beta (10-20 users)  
**Phase 4:** Open beta (100+ users)  
**Launch:** General availability

### Rollback Plan

**If critical bug detected:**
1. Immediately rollback to previous version (< 5 minutes)
2. Notify users (status page)
3. Hotfix in `hotfix/*` branch
4. Deploy hotfix after QA approval
5. Post-mortem within 24 hours

**Rollback Commands:**
```bash
# Revert to previous production build
git revert HEAD --no-commit
git push origin main

# OR use deployment platform rollback (Vercel, Netlify)
vercel rollback <deployment-id>
```

---

## Post-Launch

### Week 1: Monitoring & Hotfixes
- **Daily:** Check error logs, performance metrics
- **Goal:** Zero critical bugs
- **Metrics:** Error rate, crash rate, load time

### Week 2-4: User Feedback
- **Collect feedback:** In-app surveys, support tickets
- **Prioritize improvements:** High-impact, low-effort first
- **Iterate:** Ship minor improvements weekly

### Month 2: Feature Roadmap
- **Review open questions from proposal:**
  - Mobile PWA strategy
  - Theme customization (user-defined accent colors)
  - Export/backup UI
  - Collaboration (multi-user support)
  - Notifications (in-app, push, email)

- **Plan next phase:**
  - Advanced AI features (summarization, insights)
  - Integrations (Obsidian, Notion, Google Calendar)
  - Analytics dashboard (habit trends, task completion)

### Ongoing: Maintenance
- **Weekly:** Dependency updates
- **Monthly:** Accessibility audit
- **Quarterly:** Performance review

---

## Appendix

### Key Milestones Summary

| Phase | Milestone | Duration | Deliverables |
|-------|-----------|----------|--------------|
| **Phase 1** | Foundation | 10 days | Design system, components, shell |
| **Phase 2** | Core Surfaces | 12 days | Chat, Tasks, Habits |
| **Phase 3** | Polish | 12 days | Advanced features, performance |
| **Phase 4** | Production | 11 days | Mobile, a11y, deployment |
| **TOTAL** | — | **~7 weeks** | Production-ready app |

### Dependencies Matrix

```
Phase 1.1 (Design System)
  ↓
Phase 1.2 (Components) ← Depends on 1.1
  ↓
Phase 1.3 (Shell) ← Depends on 1.2
  ↓
Phase 2.1 (Chat) ← Depends on 1.3
Phase 2.2 (Tasks) ← Depends on 1.3
Phase 2.3 (Habits) ← Depends on 1.3
  ↓
Phase 3.1 (Advanced) ← Depends on 2.*
Phase 3.2 (Polish) ← Depends on 2.*
Phase 3.3 (Performance) ← Depends on 2.*
  ↓
Phase 4.1 (Mobile) ← Depends on 3.*
Phase 4.2 (A11y) ← Depends on 3.*
Phase 4.3 (Prod) ← Depends on 4.1, 4.2
```

### Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Performance** | | |
| Time to Interactive | < 2s | Lighthouse |
| First Contentful Paint | < 1s | Lighthouse |
| Bundle Size (gzipped) | < 500kb | Webpack analyzer |
| Animation Frame Rate | 60fps | Chrome DevTools |
| **Accessibility** | | |
| WCAG Compliance | AA | axe-core, manual |
| Keyboard Navigation | 100% | Manual testing |
| Screen Reader Support | 100% | VoiceOver, NVDA |
| **User Experience** | | |
| Task Completion Rate | > 95% | User testing |
| Error Rate | < 1% | Sentry |
| User Satisfaction (NPS) | > 50 | Survey |
| **Development** | | |
| Test Coverage | > 80% | Vitest |
| Build Time | < 1 min | CI/CD |
| Deployment Frequency | Daily | GitHub |

### Team Roles

| Role | Responsibilities | Phases |
|------|------------------|--------|
| **Frontend Lead** | Architecture, code review | All |
| **UI Developer 1** | Chat, Tasks | Phase 2 |
| **UI Developer 2** | Habits, Charts | Phase 2-3 |
| **Design Lead** | Design system, QA | Phase 1, 3 |
| **Backend Lead** | Zero Sync schema, API | Phase 1-2 |
| **QA Engineer** | Testing, accessibility | Phase 3-4 |
| **DevOps** | CI/CD, deployment | Phase 4 |

---

## Next Steps

**Immediate Actions (Week 0):**
1. [ ] Review and approve implementation plan
2. [ ] Assign team roles and responsibilities
3. [ ] Set up project management board (Linear, Jira)
4. [ ] Schedule kickoff meeting
5. [ ] Define Zero Sync schema (threads, tasks, habits)
6. [ ] Set up development environment
7. [ ] Create feature branch: `feature/ui-redesign`

**Week 1 Goals:**
- [ ] Complete Milestone 1.1 (Design System)
- [ ] Begin Milestone 1.2 (Components)

**Weekly Check-ins:**
- **Monday:** Sprint planning, assign tasks
- **Wednesday:** Mid-week sync, unblock issues
- **Friday:** Demo progress, retrospective

---

---

## Appendix B: Current File Structure

> Generated January 13, 2026

```
packages/app/
├── package.json                 # Dependencies: @dnd-kit, d3, date-fns, next-themes, cmdk
├── src/
│   ├── routes/
│   │   ├── __root.tsx          # Root layout with AppLayout + ThemeProvider
│   │   ├── index.tsx           # Home redirect to /chat
│   │   ├── chat/
│   │   │   ├── index.tsx       # Thread list view
│   │   │   └── $threadId.tsx   # Conversation view
│   │   ├── tasks/
│   │   │   └── index.tsx       # Eisenhower board + list view
│   │   ├── habits/
│   │   │   └── index.tsx       # Habit list + contribution chart
│   │   ├── files/
│   │   │   └── index.tsx       # Placeholder "Coming Soon"
│   │   └── settings/
│   │       └── index.tsx       # Theme toggle
│   │
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppLayout.tsx   # Main layout wrapper
│   │   │   ├── TopBar.tsx      # 60px header with logo, search, avatar
│   │   │   ├── AppSidebar.tsx  # 240px collapsible nav
│   │   │   └── MainContent.tsx # Flex content area
│   │   │
│   │   ├── chat/
│   │   │   ├── ThreadCard.tsx
│   │   │   ├── ThreadList.tsx
│   │   │   ├── MessageBubble.tsx
│   │   │   ├── ToolUseCard.tsx
│   │   │   ├── MessageInput.tsx
│   │   │   ├── StreamingIndicator.tsx
│   │   │   └── ConversationView.tsx
│   │   │
│   │   ├── tasks/
│   │   │   ├── TaskBoard.tsx
│   │   │   ├── TaskQuadrant.tsx
│   │   │   ├── TaskCard.tsx
│   │   │   ├── TaskList.tsx
│   │   │   ├── TaskDetailModal.tsx
│   │   │   ├── TaskInbox.tsx
│   │   │   └── ViewSwitcher.tsx
│   │   │
│   │   ├── habits/
│   │   │   ├── HabitCard.tsx
│   │   │   ├── HabitList.tsx
│   │   │   ├── ContributionChart.tsx  # D3.js heatmap
│   │   │   ├── HabitDetailModal.tsx
│   │   │   └── HabitCalendar.tsx
│   │   │
│   │   ├── CommandPalette.tsx   # Cmd+K global search
│   │   ├── EmptyState.tsx       # Reusable empty state
│   │   ├── Skeleton.tsx         # Loading skeletons
│   │   └── ThemeProvider.tsx    # next-themes wrapper
│   │
│   ├── hooks/
│   │   ├── use-threads.ts       # ⚠️ useState mock - needs Zero
│   │   ├── use-tasks.ts         # ⚠️ useState mock - needs Zero
│   │   ├── use-habits.ts        # ⚠️ useState mock - needs Zero
│   │   ├── use-sidebar-state.ts # LocalStorage sidebar persistence
│   │   └── use-keyboard-shortcuts.ts
│   │
│   ├── types/
│   │   ├── thread.ts            # Thread, Message interfaces
│   │   ├── task.ts              # Task, TaskPriority, TaskStatus
│   │   └── habit.ts             # Habit, HabitEntry, HabitType
│   │
│   ├── data/
│   │   ├── mock-threads.ts      # Sample thread/message data
│   │   ├── mock-tasks.ts        # Sample task data
│   │   └── mock-habits.ts       # Sample habit data
│   │
│   ├── lib/
│   │   └── streak-utils.ts      # calculateStreak, getStreakStatus
│   │
│   └── styles.css               # Tailwind + oklch colors + shimmer
```

### Build Status

```bash
# Last verified: January 13, 2026
$ bun run build
✓ Client build: 3.07s (520KB main bundle)
✓ SSR build: 5.26s
✓ Nitro build: 4.55s
✓ Total: ~13s
```

### Dependencies Added

```json
{
  "@dnd-kit/core": "^6.1.0",
  "@dnd-kit/sortable": "^8.0.0", 
  "@dnd-kit/utilities": "^3.2.2",
  "d3": "^7.9.0",
  "@types/d3": "^7.4.3",
  "date-fns": "^4.1.0",
  "next-themes": "^0.4.4",
  "cmdk": "^1.0.0"
}
```

---

**End of Implementation Plan**

*For questions or feedback, contact the project lead.*
