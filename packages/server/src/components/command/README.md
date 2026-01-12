# Command Palette

Linear-style command palette for quick navigation and actions.

## Usage

The command palette is automatically integrated into the AppLayout and can be accessed with the keyboard shortcut `Cmd+K` (or `Ctrl+K` on Windows/Linux).

## Features

- **Keyboard shortcut**: `Cmd+K` / `Ctrl+K` to open
- **Fuzzy search**: Type to filter commands
- **Recent commands**: Shows your 5 most recent commands at the top
- **Contextual commands**: Commands change based on the current route
- **Keyboard navigation**: Use arrow keys to navigate, Enter to select, Escape to close

## Available Commands

### Navigation
- **Go to Threads** - Navigate to threads page (keywords: g, t, threads, chat)
- **Go to Inbox** - Navigate to inbox page (keywords: g, i, inbox, tasks)
- **Go to Today** - Navigate to today page (keywords: g, d, today, tasks)
- **Go to Habits** - Navigate to habits page (keywords: g, h, habits)
- **Go to Tasks** - Navigate to tasks page (keywords: tasks, todo)
- **Go to Workers** - Navigate to workers page (keywords: workers, agents)
- **Go to Schedules** - Navigate to schedules page (keywords: schedules, automation)

### Actions
- **New Thread** - Create a new thread (keywords: c, create, new, thread)
- **New Task** - Create a new task (keywords: n, new, task, todo)
- **Focus Search** - Focus the global search (keywords: /, search, find)

### Contextual
Contextual commands appear based on the current route. For example:
- On thread pages: Archive Thread
- On task pages: Complete Task

## Implementation Details

### Files
- `CommandPalette.tsx` - Main component with command definitions and UI
- `README.md` - This documentation file

### Hook
- `use-command.ts` - Zustand store for managing palette state and recent commands

### Dependencies
- `cmdk` - Command palette UI library by Pacocoursey
- `zustand` - State management for open/close state and recent commands
- `@tanstack/react-router` - Navigation

## Extending

To add new commands, edit `CommandPalette.tsx` and add to one of the command arrays:
- `navigationCommands` - For navigation actions
- `actionCommands` - For create/action commands
- `getContextualCommands()` - For route-specific commands

Example:
```tsx
{
  id: 'new-command',
  label: 'New Command',
  icon: IconComponent,
  keywords: ['keyword1', 'keyword2'],
  action: () => {
    // Your action here
    setOpen(false)
    addRecentCommand('new-command')
  },
  group: 'actions',
}
```

## Styling

The command palette follows Linear's design aesthetic:
- Dark, minimal design
- Smooth animations on open/close
- Focus states for keyboard navigation
- Subtle borders and shadows
