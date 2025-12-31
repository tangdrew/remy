# Task @-Mentions in Web Chat

## Overview

This feature enables users to @-mention tasks in the web app chat, pulling task context into messages so the agent can work on specific tasks and potentially mark them complete.

## Current State

### What Exists

- **Task Database**: Full-featured task system with `tasks` table (id, title, description, status, priority, due dates, tags, etc.)
- **Task Queries**: `listTasks()`, `getTask()`, `updateTask()` in `packages/hub/src/db/queries/tasks.ts`
- **Task Tools**: Agent already has `tasks.list`, `tasks.create`, `tasks.update`, `tasks.complete` tools
- **TanStack DB Sync**: Tasks synced to client via Durable Streams, accessible via `useTasks()` hook
- **Simple Chat Input**: Basic `<textarea>` in `MessageInput.tsx` - no autocomplete/mention support
- **Message Protocol**: `MessageSendCommand` with just `{ type, content, threadId }`

### What's Missing

- UI for @-mention autocomplete
- Enhanced message parsing for context injection
- System prompt injection mechanism

## Design

### Approach: Parse-and-Inject

Instead of modifying the message schema, we:

1. **Client**: Provide @-mention UI that inserts `@task[<id>]` markers into message text
2. **Hub**: Parse these markers, fetch task context, and inject into the system prompt

This approach:

- Minimizes schema changes
- Keeps message storage simple (just text)
- Lets the agent see full task context naturally
- Is extensible to other mention types (`@file[...]`, `@thread[...]`)

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Web Client                            │
├─────────────────────────────────────────────────────────────┤
│  MessageInput.tsx                                           │
│  ├── Detect '@' keypress                                    │
│  ├── TaskMentionPopup                                       │
│  │   └── useTasks() → filter locally by query               │
│  └── Insert @task[id] markers into text                     │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                        Hub Server                            │
├─────────────────────────────────────────────────────────────┤
│  POST /clients/:id/commands                                 │
│  └── handleClientCommand('message.send')                    │
│      └── parseTaskMentions(content)                         │
│          └── Extracts @task[id] markers                     │
│          └── Fetches full task data (from DB)               │
│          └── Injects into agent system prompt               │
└─────────────────────────────────────────────────────────────┘
```

## Implementation Plan

### Phase 1: Hub-Side Mention Parsing

#### 1.1 Create mention parsing utility

**New file**: `packages/hub/src/utils/parse-mentions.ts`

```typescript
import { getTask } from '../db/queries/tasks'
import type { Task } from '@remy/core/types'

interface ParsedMentions {
  cleanContent: string  // Content with markers removed for display
  tasks: Task[]         // Full task objects
}

// Pattern: @task[task_abc123](Task Title)
const TASK_MENTION_PATTERN = /@task\[([^\]]+)\](?:\([^)]*\))?/g

export function parseTaskMentions(content: string): ParsedMentions {
  const taskIds = new Set<string>()
  
  // Extract all task IDs
  let match
  const pattern = new RegExp(TASK_MENTION_PATTERN.source, 'g')
  while ((match = pattern.exec(content)) !== null) {
    taskIds.add(match[1])
  }
  
  // Fetch full task data
  const tasks: Task[] = []
  for (const id of taskIds) {
    const task = getTask(id)
    if (task) tasks.push(task)
  }
  
  // Clean content (keep readable version)
  const cleanContent = content.replace(TASK_MENTION_PATTERN, (_, id) => {
    const task = tasks.find(t => t.id === id)
    return task ? `[Task: ${task.title}]` : '[Task: Unknown]'
  })
  
  return { cleanContent, tasks }
}

export function formatTaskContext(tasks: Task[]): string {
  if (tasks.length === 0) return ''
  
  const taskDescriptions = tasks.map(t => `
## Task: ${t.title}
- **ID**: ${t.id}
- **Status**: ${t.status}
- **Priority**: ${t.priority} (0=none, 1=low, 2=medium, 3=high)
- **Due**: ${t.dueAt?.toISOString() ?? 'Not set'}
- **Project**: ${t.project ?? 'None'}
- **Tags**: ${t.tags.length > 0 ? t.tags.join(', ') : 'None'}
- **Description**: ${t.description ?? 'No description'}
- **Agent Actionable**: ${t.agentActionable ? 'Yes' : 'No'}
`).join('\n')

  return `
<referenced-tasks>
The user has referenced the following tasks. You can use the tasks.update or tasks.complete tools to modify these tasks if appropriate.

${taskDescriptions}
</referenced-tasks>
`
}
```

#### 1.2 Integrate into handleClientCommand

**Modify**: `packages/hub/src/server.ts`

In the `case 'message.send':` block, after creating the message but before triggering the agent:

```typescript
import { parseTaskMentions, formatTaskContext } from './utils/parse-mentions'

// Inside handleClientCommand, case 'message.send':
let taskContext = ''

// Parse task mentions from content
if (content.includes('@task[')) {
  const parsed = parseTaskMentions(content)
  taskContext = formatTaskContext(parsed.tasks)
}

// When triggering agent, inject task context into system prompt
if (agentConfig && taskContext) {
  // Prepend task context as a system message or inject into existing system prompt
  const enrichedMessages = [
    { role: 'system' as const, content: taskContext },
    ...coreMessages
  ]
  
  runAgentConversation(
    agentConfig,
    enrichedMessages,
    { threadId, clientId },
    streams,
    workerTools
  )
}
```

### Phase 2: Frontend Autocomplete UI

#### 2.1 TaskMentionPopup Component

**New file**: `packages/web/src/components/TaskMentionPopup.tsx`

```tsx
import { useMemo, useState, useEffect } from "react";
import { useTasks } from "@/store";
import type { TaskState } from "@remy/core/state/schema";
import { cn } from "@/lib/utils";

interface TaskMentionPopupProps {
  query: string;
  position: { top: number; left: number };
  onSelect: (task: TaskState) => void;
  onClose: () => void;
}

export function TaskMentionPopup({ 
  query, 
  position, 
  onSelect, 
  onClose 
}: TaskMentionPopupProps) {
  const allTasks = useTasks();
  const [selectedIndex, setSelectedIndex] = useState(0);
  
  // Filter locally - active tasks matching query
  const filteredTasks = useMemo(() => {
    const q = query.toLowerCase();
    return allTasks
      .filter(t => 
        t.status !== 'done' && 
        t.status !== 'cancelled' &&
        t.title.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allTasks, query]);
  
  // Reset selection when results change
  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredTasks.length]);
  
  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setSelectedIndex(i => Math.min(i + 1, filteredTasks.length - 1));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setSelectedIndex(i => Math.max(i - 1, 0));
          break;
        case 'Enter':
          e.preventDefault();
          if (filteredTasks[selectedIndex]) {
            onSelect(filteredTasks[selectedIndex]);
          }
          break;
        case 'Escape':
          e.preventDefault();
          onClose();
          break;
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredTasks, selectedIndex, onSelect, onClose]);
  
  if (filteredTasks.length === 0) {
    return (
      <div 
        className="absolute z-50 bg-popover border rounded-md shadow-lg p-2 text-sm text-muted-foreground"
        style={{ top: position.top, left: position.left }}
      >
        No tasks found
      </div>
    );
  }
  
  return (
    <div 
      className="absolute z-50 bg-popover border rounded-md shadow-lg w-72 max-h-64 overflow-y-auto"
      style={{ top: position.top, left: position.left }}
    >
      {filteredTasks.map((task, i) => (
        <button
          key={task.id}
          className={cn(
            "w-full text-left px-3 py-2 hover:bg-accent transition-colors",
            i === selectedIndex && "bg-accent"
          )}
          onClick={() => onSelect(task)}
          type="button"
        >
          <div className="font-medium text-sm truncate">{task.title}</div>
          <div className="text-xs text-muted-foreground flex gap-2">
            <span>{task.status}</span>
            {task.project && <span>#{task.project}</span>}
            {task.due_at && (
              <span>Due: {new Date(task.due_at).toLocaleDateString()}</span>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}
```

#### 2.2 Modify MessageInput for @-detection

**Modify**: `packages/web/src/components/MessageInput.tsx`

```tsx
import { TaskMentionPopup } from "./TaskMentionPopup";
import type { TaskState } from "@remy/core/state/schema";

// Add state for mention popup
const [mentionState, setMentionState] = useState<{
  isOpen: boolean;
  query: string;
  position: { top: number; left: number };
} | null>(null);

// Detect @-mention trigger in handleChange
const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
  const value = e.target.value;
  setContent(value);
  
  const cursorPos = e.target.selectionStart;
  const textBeforeCursor = value.slice(0, cursorPos);
  const mentionMatch = textBeforeCursor.match(/@(\w*)$/);
  
  if (mentionMatch) {
    // Get caret position for popup placement
    const textarea = textareaRef.current;
    if (textarea) {
      const rect = textarea.getBoundingClientRect();
      setMentionState({
        isOpen: true,
        query: mentionMatch[1],
        position: { 
          top: rect.top - 200, // Position above input
          left: rect.left 
        }
      });
    }
  } else {
    setMentionState(null);
  }
};

// Handle task selection
const handleTaskSelect = (task: TaskState) => {
  const cursorPos = textareaRef.current?.selectionStart ?? content.length;
  const textBeforeCursor = content.slice(0, cursorPos);
  const textAfterCursor = content.slice(cursorPos);
  
  // Replace @query with @task[id](title)
  const newTextBefore = textBeforeCursor.replace(
    /@\w*$/,
    `@task[${task.id}](${task.title}) `
  );
  
  setContent(newTextBefore + textAfterCursor);
  setMentionState(null);
  textareaRef.current?.focus();
};

// In the JSX, add the popup
{mentionState?.isOpen && (
  <TaskMentionPopup
    query={mentionState.query}
    position={mentionState.position}
    onSelect={handleTaskSelect}
    onClose={() => setMentionState(null)}
  />
)}
```

### Phase 3: Visual Display (Optional Enhancement)

#### 3.1 TaskMentionChip Component

**New file**: `packages/web/src/components/TaskMentionChip.tsx`

```tsx
import { useTask } from "@/store";
import { cn } from "@/lib/utils";

interface TaskMentionChipProps {
  taskId: string;
  title: string;
}

export function TaskMentionChip({ taskId, title }: TaskMentionChipProps) {
  const task = useTask(taskId);
  
  return (
    <span 
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs",
        "bg-primary/10 text-primary border border-primary/20",
        "cursor-pointer hover:bg-primary/20 transition-colors"
      )}
      title={task ? `Status: ${task.status}` : 'Task not found'}
    >
      <span className="font-medium">{title}</span>
    </span>
  );
}
```

#### 3.2 Render mentions in MessageBubble

**Modify**: `packages/web/src/components/MessageBubble.tsx`

```tsx
import { TaskMentionChip } from "./TaskMentionChip";

function renderContentWithMentions(content: string) {
  const MENTION_PATTERN = /@task\[([^\]]+)\]\(([^)]+)\)/g;
  const parts: (string | JSX.Element)[] = [];
  let lastIndex = 0;
  let match;
  
  while ((match = MENTION_PATTERN.exec(content)) !== null) {
    // Add text before match
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index));
    }
    
    // Add chip for match
    parts.push(
      <TaskMentionChip 
        key={match.index} 
        taskId={match[1]} 
        title={match[2]} 
      />
    );
    
    lastIndex = match.index + match[0].length;
  }
  
  // Add remaining text
  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }
  
  return parts;
}
```

## File Changes Summary

| File | Change Type | Description |
|------|-------------|-------------|
| `packages/hub/src/utils/parse-mentions.ts` | New | Task mention parsing and context formatting |
| `packages/hub/src/server.ts` | Modify | Integrate mention parsing in `handleClientCommand` |
| `packages/web/src/components/MessageInput.tsx` | Modify | Add @-mention detection and popup trigger |
| `packages/web/src/components/TaskMentionPopup.tsx` | New | Autocomplete dropdown using `useTasks()` |
| `packages/web/src/components/TaskMentionChip.tsx` | New | Visual display of task mentions |
| `packages/web/src/components/MessageBubble.tsx` | Modify | Render task mentions as styled chips |

## User Experience Flow

1. User types `@` in the chat input
2. Popup appears with task search results (filtered from local TanStack DB)
3. User types to filter tasks (e.g., `@fix bug` searches for tasks containing "fix bug")
4. User selects task with arrow keys + Enter or clicks
5. Input shows: `@task[task_abc123](Fix login bug)` 
6. User sends message
7. Hub parses mentions, fetches full task context from database
8. Agent receives system prompt with task details in `<referenced-tasks>` block
9. Agent can use `tasks.update` or `tasks.complete` tools to modify the referenced task
10. Message displays with styled task chips (optional enhancement)

## Design Decisions

### Why Local Filtering (No API Endpoint)?

Tasks are already synced to the client via Durable Streams and accessible through the `useTasks()` hook. Benefits:

1. **Instant results** - No network latency for autocomplete
2. **Offline-capable** - Works with cached task data
3. **Less code** - No new API endpoint needed
4. **Already reactive** - Task updates automatically reflected in autocomplete
5. **Simpler architecture** - Leverages existing sync infrastructure

### Why Parse-and-Inject (Not Schema Change)?

1. **Backward compatible** - Existing messages still work
2. **Simple storage** - Messages remain plain text
3. **Flexible** - Easy to add other mention types later
4. **No migration** - No database schema changes needed

## Future Extensions

- **@file[path]**: Reference files to include in context
- **@thread[id]**: Reference other conversations
- **@schedule[id]**: Reference scheduled workflows
- **Multiple trigger characters**: `@` for tasks, `/` for commands, `#` for tags
- **Rich task chips**: Show status checkbox, priority badge in UI
- **Click-to-navigate**: Click chip to open task details panel
