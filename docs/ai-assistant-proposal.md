# AI Assistant UI/UX Proposal

**Document Type:** Design Proposal  
**Author:** QuickDawn  
**Date:** January 12, 2026  
**Status:** Implemented (UI Complete, Data Layer Pending)  
**Last Updated:** January 13, 2026  

---

## Executive Summary

This document proposes a comprehensive UI/UX vision for Remy's AI assistant interface, inspired by modern, elegant tools like Linear, Attio, and the provided screenshot. The design emphasizes clarity, speed, and a cohesive visual system built on shadcn/ui components with Tailwind CSS.

**Core Principles:**
1. **Deep modules, simple interfaces** - Hide complexity behind intuitive UI surfaces
2. **Consistent component palette** - Reusable shadcn components with unified theming
3. **Information hierarchy** - Clear visual hierarchy guides users through complex workflows
4. **Progressive disclosure** - Advanced features available but not overwhelming
5. **Speed and responsiveness** - Optimistic updates, smooth transitions, instant feedback

---

## Table of Contents

1. [Layout & Navigation](#layout--navigation)
2. [Key Surfaces](#key-surfaces)
3. [Component Palette](#component-palette)
4. [Theming & Visual Design](#theming--visual-design)
5. [Information Architecture](#information-architecture)
6. [Implementation Notes](#implementation-notes)

---

## Layout & Navigation

### Application Shell

```
┌─────────────────────────────────────────────────────────────────────────┐
│  [☰] Remy                        [Search...]              [@] [⚙️]      │  Top Bar (60px)
├───────────┬─────────────────────────────────────────────────────────────┤
│           │                                                             │
│  Primary  │                     Main Content Area                       │
│  Nav      │                                                             │
│           │                                                             │
│  ○ Chat   │                                                             │
│  ○ Tasks  │                                                             │
│  ○ Habits │                                                             │
│  ○ Files  │                                                             │
│           │                                                             │
│  ────     │                                                             │
│           │                                                             │
│  Threads  │                                                             │
│  • Today  │                                                             │
│  • Debug  │                                                             │
│  • Plan   │                                                             │
│           │                                                             │
│           │                                                             │
│  [+ New]  │                                                             │
└───────────┴─────────────────────────────────────────────────────────────┘
  240px                           Flexible (grow)
```

### Layout Characteristics

| Element | Size | Behavior | Priority |
|---------|------|----------|----------|
| **Top Bar** | 60px fixed | Always visible, global actions | P0 |
| **Primary Nav** | 240px (collapsible to 60px icon-only) | Persistent, smooth collapse transition | P0 |
| **Main Content** | Flexible (min-width: 600px) | Scrollable, supports split views | P0 |
| **Right Sidebar** | 320px (optional, context-dependent) | Slide in/out for details, metadata | P1 |

### Navigation Pattern: Hierarchical Tabs

Drawing inspiration from Linear's three-level hierarchy:

1. **Primary Navigation** (Left sidebar) - Core app sections (Chat, Tasks, Habits)
2. **Secondary Navigation** (Top of content area) - Views within section (Active, Archive, Filters)
3. **Tertiary Navigation** (Inline) - Detail views, modals, slide-overs

**Deep Module Application:**
- Simple interface: One primary nav, clear sections
- Deep functionality: Each section hides rich features (threads, filters, archives)

---

## Key Surfaces

### 1. Chat Threads View

**Purpose:** Primary interface for conversing with Remy, managing conversation threads.

#### List View (Default)

```
┌─────────────────────────────────────────────────────────────────────┐
│  Chat                                 [Filter ▾] [Sort ▾]  [+ New]  │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  🟢 Active Threads                                                  │
│  ┌───────────────────────────────────────────────────────────────┐│
│  │ Debug memory leak in worker                              2h ago││
│  │ "Can you help me track down this..."                          ││
│  │ [User] [Assistant: 8 msgs]                                     ││
│  └───────────────────────────────────────────────────────────────┘│
│                                                                     │
│  ┌───────────────────────────────────────────────────────────────┐│
│  │ Plan Q1 product roadmap                                  1d ago││
│  │ "Let's outline the key milestones..."                         ││
│  │ [User] [Assistant: 12 msgs]                        📎 3 files ││
│  └───────────────────────────────────────────────────────────────┘│
│                                                                     │
│  📦 Archived                                                        │
│  ┌───────────────────────────────────────────────────────────────┐│
│  │ Migrate to Tailwind v4                               7d ago    ││
│  │ "Walk me through the migration..."                             ││
│  │ [User] [Assistant: 24 msgs] ✓ Resolved                        ││
│  └───────────────────────────────────────────────────────────────┘│
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

**Component Breakdown:**
- **Thread Card**: `Card` (shadcn) with hover states
- **Status Badge**: `Badge` variant for thread status (active, archived, resolved)
- **Action Menu**: `DropdownMenu` (kebab menu)
- **New Thread Button**: `Button` variant="default" with `Plus` icon

#### Conversation View

```
┌─────────────────────────────────────────────────────────────────────┐
│  ← Back   Debug memory leak in worker                    [⋯] [✓]   │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  [User]  2:34 PM                                                    │
│  Can you help me track down this memory leak? The worker...        │
│                                                                     │
│  [Remy]  2:35 PM                                                    │
│  I'll help you investigate. Let me check the worker logs...        │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ 🔧 Tool: read_file                                          │  │
│  │ /packages/worker/src/runtime.ts                             │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  I found several potential sources. The event listener on line...  │
│                                                                     │
│                                                                     │
│  [User]  2:36 PM                                                    │
│  Good catch! Can you show me the full function?                    │
│                                                                     │
│ ···                                                                 │
│                                                                     │
├─────────────────────────────────────────────────────────────────────┤
│ Message Remy...                                        [📎] [Send] │
└─────────────────────────────────────────────────────────────────────┘
```

**Component Breakdown:**
- **Message Bubble**: Custom component with role-based styling
- **Tool Use Card**: `Card` with `cn("border-l-4 border-blue-500")` for distinction
- **Code Block**: `shiki` syntax highlighting in `pre` wrapper
- **Input Area**: `Textarea` with auto-resize, `Button` for send
- **Attachment Button**: `Button` variant="ghost" with `Paperclip` icon

**Design Notes:**
- **Visual Hierarchy**: User messages align left, assistant right (or vice versa - TBD)
- **Tool Visibility**: Tool calls are visually distinct but not overwhelming
- **Streaming Indicator**: Subtle animated dots during response generation
- **Inline Actions**: Hover to reveal copy, edit, regenerate actions

---

### 2. Task Management View

**Purpose:** Eisenhower matrix-style task organization with AI agent integration.

#### Board View (Default)

```
┌─────────────────────────────────────────────────────────────────────┐
│  Tasks                     [Board] [List] [Calendar]    [+ New Task]│
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  🚨 Do First (Urgent + Important)     ⏰ Schedule (Not Urgent + Important)│
│  ┌─────────────────────────────────┐ ┌─────────────────────────────┐│
│  │ ⚡ Fix production auth bug      │ │ 📝 Q1 planning              ││
│  │ Due: Today, 5pm                 │ │ Due: Fri, Jan 17            ││
│  │ @agent-actionable               │ │                             ││
│  └─────────────────────────────────┘ └─────────────────────────────┘│
│  ┌─────────────────────────────────┐ ┌─────────────────────────────┐│
│  │ 🎨 Design review with team      │ │ 🔍 Research competitor APIs ││
│  │ Due: Tomorrow, 2pm              │ │ Due: Next week              ││
│  └─────────────────────────────────┘ └─────────────────────────────┘│
│                                                                     │
│  ⚡ Delegate (Urgent + Not Important) 🗑️ Delete (Not Urgent + Not Important)│
│  ┌─────────────────────────────────┐ ┌─────────────────────────────┐│
│  │ 📧 Reply to support emails      │ │ 💡 Explore new framework    ││
│  │ Due: Today                      │ │                             ││
│  └─────────────────────────────────┘ └─────────────────────────────┘│
│                                                                     │
│  📥 Inbox (23)                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

**Component Breakdown:**
- **Quadrant**: `Card` with title, accent color on border-top
- **Task Card**: Drag-and-drop enabled `Card` (using `@dnd-kit`)
- **Task Badge**: `Badge` variants for status, priority, agent-actionable
- **View Switcher**: `Tabs` (shadcn) for Board/List/Calendar
- **Inbox Badge**: `Badge` variant="secondary" with count

#### List View

```
┌─────────────────────────────────────────────────────────────────────┐
│  Tasks                     [Board] [List] [Calendar]    [+ New Task]│
├─────────────────────────────────────────────────────────────────────┤
│  [Filter: All] [Sort: Priority ▾] [Group: Status ▾]                │
├─────────────────────────────────────────────────────────────────────┤
│  ☐ Fix production auth bug                          🔴 High  Today │
│     @agent-actionable #bug                                          │
│                                                                     │
│  ☐ Design review with team                          🟡 Med  Tomorrow│
│     #design #meeting                                                │
│                                                                     │
│  ☐ Q1 planning                                       🔵 Low  Jan 17 │
│     #planning                                                       │
│                                                                     │
│  ☑ Migrate to Tailwind v4                          ✓ Done  Jan 10 │
│     #technical-debt                                                 │
└─────────────────────────────────────────────────────────────────────┘
```

**Component Breakdown:**
- **Task Row**: `Checkbox`, text with hover to reveal actions
- **Priority Dot**: Colored circle with `cn()` utility
- **Filters**: `Select` (shadcn) for filter/sort/group
- **Completion State**: Strike-through with muted text for done tasks

**Design Notes:**
- **Agent Integration**: Tasks marked `@agent-actionable` show distinct badge
- **Obsidian Sync**: Visual indicator for tasks synced from Obsidian vault
- **Quick Actions**: Hover reveals inline edit, assign to thread, delete
- **Drag to Reorder**: Smooth animations using `@dnd-kit/sortable`

---

### 3. Habit Tracking View

**Purpose:** GitHub contribution graph-inspired habit visualization with daily check-ins.

#### Active Habits + Contribution Chart

```
┌─────────────────────────────────────────────────────────────────────┐
│  Habits                                           [+ New Habit]     │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  📊 Your Streak                                                     │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │  Jan   Feb   Mar   Apr   May   Jun   Jul   Aug   Sep   Oct  │  │
│  │  ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░    │  │
│  │  ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░    │  │
│  │  ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░ ░░░░░░    │  │
│  │                                                              │  │
│  │  Less ░ ░ ▓ ▓ ▓ More                                         │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  ✅ Today (3/5 complete)                                            │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ ☑️ Morning meditation                      30 min  [✓ Done] │  │
│  │ 🔥 7 day streak                                              │  │
│  └─────────────────────────────────────────────────────────────┘  │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ ☐ Exercise                                 0/60 min  [Log]  │  │
│  │ Target: 60 min/day                                           │  │
│  └─────────────────────────────────────────────────────────────┘  │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ ☑️ Read                                    45 min  [✓ Done] │  │
│  │ 🔥 3 day streak                                              │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

**Component Breakdown:**
- **Contribution Chart**: D3.js heatmap (already in package.json) in `Card`
- **Habit Card**: `Card` with completion checkbox, streak badge
- **Numeric Input**: `Input` type="number" for quantity-based habits
- **Log Button**: `Button` variant="default" size="sm"
- **Streak Badge**: `Badge` with fire emoji and count

#### Habit Detail View (Modal/Slide-over)

```
┌─────────────────────────────────────────────────────────────────────┐
│  ← Back to Habits     Morning meditation                  [⋯]      │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  📊 Overview                                                        │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │  Current Streak: 🔥 7 days                                  │  │
│  │  Longest Streak: 🏆 14 days                                 │  │
│  │  Completion Rate: 85% (last 30 days)                        │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  📅 History (January)                                               │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │  M  T  W  T  F  S  S                                         │  │
│  │  ✓  ✓  ✓  ✓  ✓  ✓  ✗                                         │  │
│  │  ✓  ✓  ✗  ✓  ✓  ✓  ✓                                         │  │
│  │  ✓  ·  ·  ·  ·  ·  ·                                         │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  ✏️ Log Entry                                                       │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │  Date: [Jan 12, 2026 ▾]                                     │  │
│  │  Duration: [30] minutes                                      │  │
│  │  Notes: [Optional notes...]                                  │  │
│  │                                                              │  │
│  │                                       [Cancel]  [Log Entry] │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

**Component Breakdown:**
- **Stats Card**: `Card` with key metrics
- **Calendar Grid**: Custom component or `react-day-picker` styled
- **Log Form**: `Label`, `Input`, `Textarea`, `Button` from shadcn
- **Date Picker**: `Popover` + `Calendar` (shadcn)

**Design Notes:**
- **Gamification**: Streaks, completion rates, longest streak
- **Visual Feedback**: Checkmarks, colors, fire emoji for streaks
- **Backfill Support**: Date picker allows logging past entries
- **Contribution Chart**: GitHub-style heatmap provides at-a-glance progress

---

## Component Palette

### Core shadcn Components

Drawing from the existing `components.json` configuration (New York style, slate base color):

| Component | Use Case | Variants |
|-----------|----------|----------|
| `Button` | Primary actions | `default`, `secondary`, `ghost`, `outline`, `destructive` |
| `Card` | Content containers | Header, content, footer composition |
| `Badge` | Status indicators | `default`, `secondary`, `destructive`, `outline` |
| `Input` | Text entry | Standard, with icon, with validation |
| `Textarea` | Long-form text | Auto-resize enabled |
| `Select` | Dropdowns | Native feel with Radix |
| `Tabs` | View switching | Underline style for navigation |
| `Dialog` | Modals | Full overlay with focus trap |
| `DropdownMenu` | Context menus | Keyboard navigable |
| `Checkbox` | Boolean selection | Indeterminate support |
| `Separator` | Visual dividers | Horizontal/vertical |
| `Avatar` | User representation | Fallback to initials |
| `Tooltip` | Contextual help | Delay, arrow positioning |
| `ScrollArea` | Contained scrolling | Custom scrollbar styling |
| `Popover` | Floating content | Collision detection |

### Custom Components

Components not in shadcn but needed for Remy:

| Component | Purpose | Base Technology |
|-----------|---------|-----------------|
| `MessageBubble` | Chat message display | Custom, role-based styling |
| `ToolUseCard` | Tool execution visualization | `Card` with custom border |
| `ThreadCard` | Thread list item | `Card` + `Badge` composition |
| `TaskCard` | Draggable task item | `Card` + `@dnd-kit` |
| `ContributionChart` | Habit heatmap | D3.js + SVG |
| `HabitCalendar` | Month view calendar | Custom grid or `react-day-picker` |
| `CodeBlock` | Syntax highlighted code | `shiki` + `react-markdown` |
| `StreamingIndicator` | Typing animation | CSS animation + `span` |

### Composition Patterns

**Deep Module Application:**
- **Simple interface**: Each component has clear, minimal props
- **Rich functionality**: Internal complexity (keyboard nav, accessibility) hidden

Example: `MessageBubble`
```tsx
// Simple interface
<MessageBubble role="assistant" content="..." timestamp={date} />

// Deep functionality (hidden):
// - Markdown rendering
// - Code block syntax highlighting
// - Copy button on hover
// - Timestamp formatting
// - Role-based styling
// - Accessibility labels
```

---

## Theming & Visual Design

### Color System

Inspired by Linear's sophisticated, muted palette and Attio's refined aesthetic:

#### Base Colors (Tailwind CSS Variables)

```css
/* Light Mode */
:root {
  /* Background hierarchy */
  --background: 0 0% 100%;           /* #FFFFFF - Main canvas */
  --surface: 0 0% 98%;               /* #FAFAFA - Cards, panels */
  --surface-raised: 0 0% 96%;        /* #F5F5F5 - Hover states */
  
  /* Text hierarchy */
  --foreground: 222 47% 11%;         /* #1A1F2E - Primary text */
  --muted-foreground: 215 16% 47%;   /* #64748B - Secondary text */
  --accent-foreground: 222 47% 11%;  /* Accent text */
  
  /* Borders & dividers */
  --border: 214 32% 91%;             /* #E2E8F0 - Subtle dividers */
  --input: 214 32% 91%;              /* Input borders */
  
  /* Semantic colors */
  --primary: 222 47% 11%;            /* #1A1F2E - Primary actions */
  --secondary: 210 40% 96%;          /* #F1F5F9 - Secondary actions */
  --destructive: 0 84% 60%;          /* #E53E3E - Destructive actions */
  --success: 142 71% 45%;            /* #10B981 - Success states */
  --warning: 38 92% 50%;             /* #F59E0B - Warning states */
  
  /* Accent colors (for threads, tags, etc.) */
  --accent-blue: 217 91% 60%;        /* #4C9AFF */
  --accent-purple: 262 83% 58%;      /* #7C3AED */
  --accent-green: 142 71% 45%;       /* #10B981 */
  --accent-orange: 24 95% 53%;       /* #F97316 */
  --accent-pink: 330 81% 60%;        /* #EC4899 */
}

/* Dark Mode */
.dark {
  --background: 222 47% 11%;         /* #1A1F2E - Main canvas */
  --surface: 217 33% 17%;            /* #1E293B - Cards, panels */
  --surface-raised: 215 28% 21%;     /* #273449 - Hover states */
  
  --foreground: 210 40% 98%;         /* #F8FAFC - Primary text */
  --muted-foreground: 215 16% 65%;   /* #94A3B8 - Secondary text */
  
  --border: 217 33% 23%;             /* #334155 - Subtle dividers */
  
  /* Semantic colors adjusted for dark mode */
  --primary: 210 40% 98%;
  --secondary: 217 33% 20%;
  --destructive: 0 84% 60%;
  --success: 142 71% 45%;
  --warning: 38 92% 50%;
}
```

#### Typography Scale

Following Tailwind's default scale with adjustments:

| Element | Size | Weight | Line Height | Usage |
|---------|------|--------|-------------|-------|
| `text-4xl` | 36px | 600 | 1.2 | Page titles |
| `text-3xl` | 30px | 600 | 1.3 | Section headers |
| `text-2xl` | 24px | 600 | 1.4 | Card titles |
| `text-xl` | 20px | 500 | 1.5 | Subheadings |
| `text-lg` | 18px | 500 | 1.5 | Emphasized text |
| `text-base` | 16px | 400 | 1.6 | Body text (default) |
| `text-sm` | 14px | 400 | 1.5 | Secondary text |
| `text-xs` | 12px | 400 | 1.4 | Metadata, labels |

**Font Stack:**
```css
font-family: 'Inter var', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
```

*(Consider loading Inter from Google Fonts or Bunny Fonts for variable font support)*

### Spacing & Layout

**Consistent spacing scale** (Tailwind default, Fibonacci-inspired):

- `0`: 0px
- `1`: 4px
- `2`: 8px
- `3`: 12px
- `4`: 16px
- `5`: 20px
- `6`: 24px
- `8`: 32px
- `10`: 40px
- `12`: 48px
- `16`: 64px
- `20`: 80px

**Layout grid**: 8px base unit for alignment

### Border Radius

Subtle, modern radii:

- `rounded-sm`: 4px (small elements, badges)
- `rounded-md`: 6px (buttons, inputs)
- `rounded-lg`: 8px (cards, dialogs)
- `rounded-xl`: 12px (prominent cards, images)

### Shadows

Layered depth system:

```css
--shadow-sm: 0 1px 2px 0 rgb(0 0 0 / 0.05);
--shadow-md: 0 4px 6px -1px rgb(0 0 0 / 0.1);
--shadow-lg: 0 10px 15px -3px rgb(0 0 0 / 0.1);
--shadow-xl: 0 20px 25px -5px rgb(0 0 0 / 0.1);
```

Use sparingly: cards on hover, dialogs, popovers.

### Animation & Transitions

**Micro-interactions** (Linear-inspired):

```css
/* Smooth, natural easing */
--ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
--ease-spring: cubic-bezier(0.68, -0.55, 0.265, 1.55);

/* Duration scale */
--duration-fast: 150ms;
--duration-base: 200ms;
--duration-slow: 300ms;
```

**Apply to:**
- Hover states (background, border, shadow)
- Panel collapse/expand
- Dialog open/close
- Skeleton loading states

---

## Information Architecture

### Navigation Hierarchy

```
Level 1: Primary Sections (Left Sidebar)
├── Chat (Conversations)
├── Tasks (Task Management)
├── Habits (Habit Tracking)
├── Files (Context Browser)
└── Settings

Level 2: Views within Section (Top Tabs)
├── Chat
│   ├── Active (default)
│   ├── Archived
│   └── Search
├── Tasks
│   ├── Board (Eisenhower)
│   ├── List
│   └── Calendar
└── Habits
    ├── Active (default)
    ├── Archived
    └── Analytics

Level 3: Detail Views (Modal/Slide-over/Inline)
├── Thread Detail
├── Task Detail
└── Habit Detail
```

### Content Prioritization

Using "jobs to be done" framework:

| Job | User Need | Primary Surface | Secondary Actions |
|-----|-----------|-----------------|-------------------|
| **Chat with AI** | Quick conversation access | Thread list + input | Archive, search, export |
| **Manage tasks** | See what's urgent, track progress | Eisenhower board | Create, edit, filter, sync |
| **Track habits** | Log daily, see streaks | Active habits + contribution chart | Log past, view details, archive |
| **Find context** | Search past threads, files | Global search, file browser | Filter by date, tag |

### Progressive Disclosure

**Level 1 (Always Visible):**
- Primary navigation
- Current thread/task/habit
- Input area (chat) or primary action (tasks, habits)

**Level 2 (One Click Away):**
- Filters, sorts, views
- Create new item
- Settings, profile

**Level 3 (Contextual):**
- Detail views (click card)
- Bulk actions (select mode)
- Advanced settings (nested menus)

---

## Implementation Notes

### Technology Stack Alignment

| Layer | Technology | Status |
|-------|------------|--------|
| **Framework** | React 19 + TanStack Router | ✅ In place |
| **Styling** | Tailwind CSS v4 + shadcn/ui | ✅ In place |
| **Components** | Radix UI primitives | ✅ In place |
| **State** | Zero Sync (Durable Streams) | ✅ In place |
| **Animation** | CSS transitions + Framer Motion (optional) | ⏳ Consider |
| **Charts** | D3.js | ✅ In place |
| **Code Highlighting** | Shiki | ✅ In place |
| **Markdown** | react-markdown + remark-gfm | ✅ In place |

### Migration Path

**Phase 1: Foundation (Week 1-2)**
- Set up theme tokens in Tailwind config
- Create base component library (Button, Card, Badge, Input)
- Implement layout shell (TopBar, Sidebar, MainContent)

**Phase 2: Core Surfaces (Week 3-4)**
- Chat thread list + conversation view
- Task board view (Eisenhower matrix)
- Habit list with simple check-ins

**Phase 3: Polish (Week 5-6)**
- Contribution chart (D3.js heatmap)
- Advanced filters, search
- Animations, micro-interactions
- Dark mode refinement

**Phase 4: Enhancement (Week 7+)**
- Mobile responsive (if applicable)
- Keyboard shortcuts
- Accessibility audit (ARIA, focus management)
- Performance optimization (virtualization for long lists)

### Key Design Patterns

#### 1. Optimistic Updates
```tsx
// Example: Habit check-in
async function toggleHabit(habitId: string) {
  // Optimistic update (instant UI feedback)
  setHabits(prev => 
    prev.map(h => h.id === habitId 
      ? { ...h, completed: !h.completed } 
      : h
    )
  );
  
  // Background sync
  try {
    await api.habits.toggle(habitId);
  } catch (error) {
    // Rollback on error
    setHabits(prev => 
      prev.map(h => h.id === habitId 
        ? { ...h, completed: !h.completed } 
        : h
      )
    );
    toast.error("Failed to update habit");
  }
}
```

#### 2. Skeleton Loading States
```tsx
// Show skeleton while data loads
{isLoading ? (
  <ThreadCardSkeleton />
) : (
  <ThreadCard data={thread} />
)}
```

#### 3. Empty States
```tsx
// Graceful empty state with call-to-action
{threads.length === 0 && (
  <EmptyState
    icon={MessageSquare}
    title="No conversations yet"
    description="Start a new thread to chat with Remy"
    action={<Button onClick={createThread}>New Thread</Button>}
  />
)}
```

### Accessibility Considerations

| Feature | Implementation | Priority |
|---------|----------------|----------|
| **Keyboard Navigation** | Tab order, focus management | P0 |
| **Screen Reader** | ARIA labels, live regions | P0 |
| **Color Contrast** | WCAG AA compliance (4.5:1) | P0 |
| **Focus Indicators** | Visible outline on focus | P0 |
| **Skip Links** | "Skip to main content" | P1 |
| **Reduced Motion** | Respect `prefers-reduced-motion` | P1 |

### Performance Targets

| Metric | Target | Strategy |
|--------|--------|----------|
| **Time to Interactive** | < 2s | Code splitting, lazy load routes |
| **First Contentful Paint** | < 1s | Server-side rendering (if needed) |
| **List Rendering** | < 100ms | Virtualization for 100+ items |
| **Animation Frame Rate** | 60fps | CSS transforms, GPU acceleration |

---

## Appendix

### Reference Inspiration

**Linear** (linear.app)
- Muted color palette
- Subtle borders, shadows
- Fast, keyboard-first navigation
- Hierarchical tabs

**Attio** (attio.com)
- Clean, spacious layouts
- Modern typography
- Thoughtful micro-interactions
- Data-dense but not cluttered

**GitHub Contribution Graph**
- Iconic heatmap visualization
- Tooltips on hover
- Color scale for intensity
- Year-at-a-glance view

### Open Questions

1. **Mobile Strategy**: Responsive web app or separate mobile PWA?
2. **Theme Customization**: Allow user-defined accent colors?
3. **Export/Backup**: UI for exporting threads, tasks, habit data?
4. **Collaboration**: Multi-user support (future scope)?
5. **Notifications**: In-app vs. browser push vs. email?

---

## Implementation Status

> **Last Updated:** January 13, 2026

### What's Complete

The UI has been fully implemented in `packages/app/`. All components build successfully.

| Surface | Status | Notes |
|---------|--------|-------|
| **Application Shell** | ✅ Complete | TopBar, Sidebar, MainContent, ThemeProvider |
| **Chat Interface** | ✅ Complete | ThreadList, ConversationView, MessageBubble, ToolUseCard, StreamingIndicator |
| **Task Management** | ✅ Complete | Eisenhower board, list view, drag-drop with @dnd-kit |
| **Habit Tracking** | ✅ Complete | HabitList, ContributionChart (D3.js), HabitCalendar |
| **Command Palette** | ✅ Complete | Cmd+K global search with cmdk |
| **Polish Components** | ✅ Complete | EmptyState, Skeleton loaders |

### What's Remaining

| Item | Priority | Description |
|------|----------|-------------|
| **Zero Sync Integration** | 🔴 High | Replace mock `useState` hooks with Zero queries to PostgreSQL |
| **Advanced Filters** | 🟡 Medium | Multi-select filters, saved filter presets |
| **Export Functionality** | 🟡 Medium | Export threads/tasks as JSON/Markdown |
| **Virtualization** | 🟡 Medium | @tanstack/react-virtual for large lists |
| **Mobile Responsive** | 🟡 Medium | Bottom nav, touch gestures, compact layouts |
| **Accessibility Audit** | 🟡 Medium | WCAG AA compliance, screen reader testing |

### Key Files

```
packages/app/
├── src/
│   ├── components/
│   │   ├── layout/          # AppLayout, TopBar, AppSidebar, MainContent
│   │   ├── chat/            # ThreadCard, ThreadList, MessageBubble, etc.
│   │   ├── tasks/           # TaskBoard, TaskQuadrant, TaskCard, etc.
│   │   ├── habits/          # HabitCard, ContributionChart, HabitCalendar
│   │   ├── CommandPalette.tsx
│   │   ├── EmptyState.tsx
│   │   ├── Skeleton.tsx
│   │   └── ThemeProvider.tsx
│   ├── hooks/
│   │   ├── use-threads.ts   # ⚠️ Mock data - needs Zero
│   │   ├── use-tasks.ts     # ⚠️ Mock data - needs Zero  
│   │   ├── use-habits.ts    # ⚠️ Mock data - needs Zero
│   │   ├── use-sidebar-state.ts
│   │   └── use-keyboard-shortcuts.ts
│   ├── types/               # Thread, Task, Habit TypeScript interfaces
│   ├── data/                # Mock data for development
│   ├── lib/                 # Utilities (streak-utils.ts)
│   └── routes/              # TanStack Router pages
```

### Next Steps

1. **Connect to Zero Sync** - The hooks in `src/hooks/` are designed with stable APIs ready for Zero migration:
   ```typescript
   // Current (mock):
   const [threads, setThreads] = useState<Thread[]>(mockThreads);
   
   // Needs to become (Zero):
   const [threads] = useQuery(queries.threads.all());
   ```

2. **Commit the work** - The `packages/app/` directory and these docs are untracked in git

---

**End of Proposal**

*For questions or feedback, contact the design team.*
