# Navigation & UX Components Usage Guide

This guide shows how to use the new keyboard navigation hooks and sidebar component.

## Components

### 1. `useScrollAcceleration` Hook

Provides momentum-based scrolling with macOS-style acceleration.

```typescript
import { useScrollAcceleration } from "./hooks/useScrollAcceleration";

const { scrollDelta, onScrollInput, resetVelocity } = useScrollAcceleration({
  baseAmount: 1, // Base scroll lines per press
  maxAmount: 10, // Max scroll lines when accelerated
  repeatWindow: 500, // Time window for detecting repeats (ms)
  accelerationFactor: 1.2, // Acceleration multiplier
});

// When user presses scroll key:
const scrollAmount = onScrollInput();
scrollBy(scrollAmount);

// When changing direction:
resetVelocity();
```

### 2. `useKeyboardNavigation` Hook

Provides vim-style keyboard navigation with all common shortcuts.

```typescript
import { useKeyboardNavigation } from "./hooks/useKeyboardNavigation";

const nav = useKeyboardNavigation({
  itemCount: threads.length,
  pageSize: 10,
  enableAcceleration: true,
  onIndexChange: (index) => {
    selectThread(threads[index].id);
  },
});

// In keyboard handler:
useKeyboard((key) => {
  // j or down arrow: scroll down
  if (key.name === "j" || key.name === "down") {
    nav.scrollDown();
  }

  // k or up arrow: scroll up
  if (key.name === "k" || key.name === "up") {
    nav.scrollUp();
  }

  // g: go to first item
  if (key.name === "g" && !key.shift) {
    nav.scrollToTop();
  }

  // G: go to last item
  if (key.name === "g" && key.shift) {
    nav.scrollToBottom();
  }

  // Ctrl+d: half page down
  if (key.name === "d" && key.ctrl) {
    nav.halfPageDown();
  }

  // Ctrl+u: half page up
  if (key.name === "u" && key.ctrl) {
    nav.halfPageUp();
  }

  // Page Down
  if (key.name === "pagedown") {
    nav.pageDown();
  }

  // Page Up
  if (key.name === "pageup") {
    nav.pageUp();
  }
});
```

### 3. `Sidebar` Component

Collapsible sidebar with toggle button.

```typescript
import { Sidebar } from './components/Sidebar';
import { useState } from 'react';

function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // In keyboard handler:
  useKeyboard((key) => {
    // Ctrl+b: toggle sidebar
    if (key.name === 'b' && key.ctrl) {
      setSidebarCollapsed(!sidebarCollapsed);
    }
  });

  return (
    <box flexDirection="row">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        width={35}
      >
        <ThreadList />
        <WorkerStatus />
      </Sidebar>

      <box flexGrow={1}>
        <ChatView />
      </box>
    </box>
  );
}
```

## Complete Integration Example

Here's how to integrate all components into the main app:

```typescript
import { useKeyboard } from '@opentui/react';
import { useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';

function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [focusedPanel, setFocusedPanel] = useState<'threads' | 'chat'>('threads');

  // Navigation for thread list
  const threadNav = useKeyboardNavigation({
    itemCount: threads.length,
    pageSize: 10,
    onIndexChange: (index) => {
      if (threads[index]) {
        selectThread(threads[index].id);
      }
    }
  });

  // Global keyboard handler
  useKeyboard((key) => {
    // Ctrl+b: toggle sidebar
    if (key.name === 'b' && key.ctrl) {
      setSidebarCollapsed(!sidebarCollapsed);
      return;
    }

    // Route to appropriate panel
    if (focusedPanel === 'threads') {
      // Thread list navigation
      if (key.name === 'j' || key.name === 'down') threadNav.scrollDown();
      if (key.name === 'k' || key.name === 'up') threadNav.scrollUp();
      if (key.name === 'g' && !key.shift) threadNav.scrollToTop();
      if (key.name === 'g' && key.shift) threadNav.scrollToBottom();
      if (key.name === 'd' && key.ctrl) threadNav.halfPageDown();
      if (key.name === 'u' && key.ctrl) threadNav.halfPageUp();
      if (key.name === 'pagedown') threadNav.pageDown();
      if (key.name === 'pageup') threadNav.pageUp();

      // /: start filter
      if (key.name === '/') {
        startFilter();
      }

      // Esc: clear filter
      if (key.name === 'escape') {
        clearFilter();
      }
    }
  });

  return (
    <box flexDirection="row" width="100%" height="100%">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        width={35}
      >
        <ThreadList />
        <WorkerStatus />
      </Sidebar>

      <box flexGrow={1}>
        <ChatView />
      </box>
    </box>
  );
}
```

## Keyboard Shortcuts Reference

| Shortcut      | Action                                   |
| ------------- | ---------------------------------------- |
| `j` or `↓`    | Scroll down one item (with acceleration) |
| `k` or `↑`    | Scroll up one item (with acceleration)   |
| `g`           | Go to first item                         |
| `G` (Shift+g) | Go to last item                          |
| `Ctrl+d`      | Scroll down half page                    |
| `Ctrl+u`      | Scroll up half page                      |
| `Page Down`   | Scroll down one page                     |
| `Page Up`     | Scroll up one page                       |
| `Ctrl+b`      | Toggle sidebar                           |
| `/`           | Start search/filter                      |
| `Esc`         | Cancel/clear                             |

## Notes

- Acceleration is automatic when keys are held or rapidly pressed
- Direction changes reset acceleration for smooth control
- All hooks are reusable and can work with any scrollable content
- Sidebar state should integrate with existing `focusedPanel` state in the store
