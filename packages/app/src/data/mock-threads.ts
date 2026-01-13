/**
 * Mock thread and message data
 */

import type { Message, Thread } from "../types/thread";

export const mockMessages: Message[] = [
	// Thread 1: Planning App Architecture
	{
		id: "msg-1",
		threadId: "thread-1",
		role: "user",
		content:
			"Help me plan the architecture for a task management app with habit tracking.",
		timestamp: new Date("2026-01-10T09:00:00Z"),
	},
	{
		id: "msg-2",
		threadId: "thread-1",
		role: "assistant",
		content:
			"I'll help you design the architecture. Let me search for best practices on task management systems.",
		timestamp: new Date("2026-01-10T09:00:15Z"),
		toolCalls: [
			{
				id: "tool-1",
				name: "mcp_grep",
				parameters: { pattern: "task.*management", include: "*.ts" },
				result: { matches: 5, files: ["tasks.ts", "task-manager.ts"] },
			},
		],
	},
	{
		id: "msg-3",
		threadId: "thread-1",
		role: "assistant",
		content:
			"Based on the codebase, I recommend a layered architecture with:\n1. Types layer (shared interfaces)\n2. Data hooks (using Zero Sync for real-time sync)\n3. UI components (React 19 with TanStack Start)\n4. Eisenhower Matrix for task prioritization\n\nWould you like me to create the type definitions?",
		timestamp: new Date("2026-01-10T09:01:00Z"),
	},
	{
		id: "msg-4",
		threadId: "thread-1",
		role: "user",
		content: "Yes, start with the type definitions for tasks and habits.",
		timestamp: new Date("2026-01-10T09:02:00Z"),
	},

	// Thread 2: Debugging Zero Sync
	{
		id: "msg-5",
		threadId: "thread-2",
		role: "user",
		content:
			"The Zero Sync integration is not syncing changes across devices. Can you help debug?",
		timestamp: new Date("2026-01-11T14:30:00Z"),
	},
	{
		id: "msg-6",
		threadId: "thread-2",
		role: "assistant",
		content: "Let me check the Zero Sync configuration files.",
		timestamp: new Date("2026-01-11T14:30:20Z"),
		toolCalls: [
			{
				id: "tool-2",
				name: "mcp_read",
				parameters: { filePath: "/config/zero-sync.ts" },
				result: { content: "Configuration loaded" },
			},
			{
				id: "tool-3",
				name: "mcp_grep",
				parameters: { pattern: "useQuery|useMutation", include: "*.ts" },
				result: {
					matches: 12,
					files: ["hooks/use-tasks.ts", "hooks/use-habits.ts"],
				},
			},
		],
	},
	{
		id: "msg-7",
		threadId: "thread-2",
		role: "assistant",
		content:
			"I found the issue. The Zero Sync hooks are using outdated query keys. You need to update the cache invalidation logic in the mutation handlers. I'll create a patch.",
		timestamp: new Date("2026-01-11T14:31:30Z"),
	},
	{
		id: "msg-8",
		threadId: "thread-2",
		role: "user",
		content: "Great! Can you also add optimistic updates?",
		timestamp: new Date("2026-01-11T14:33:00Z"),
	},
	{
		id: "msg-9",
		threadId: "thread-2",
		role: "assistant",
		content:
			"Absolutely. I'll add optimistic updates to all mutations. This will make the UI feel instant while the sync happens in the background.",
		timestamp: new Date("2026-01-11T14:33:15Z"),
	},

	// Thread 3: UI Component Review
	{
		id: "msg-10",
		threadId: "thread-3",
		role: "user",
		content: "Review the TaskCard component and suggest improvements.",
		timestamp: new Date("2026-01-12T10:15:00Z"),
	},
	{
		id: "msg-11",
		threadId: "thread-3",
		role: "assistant",
		content: "Let me read the TaskCard component.",
		timestamp: new Date("2026-01-12T10:15:10Z"),
		toolCalls: [
			{
				id: "tool-4",
				name: "mcp_read",
				parameters: { filePath: "/components/tasks/task-card.tsx" },
				result: { lines: 150 },
			},
		],
	},
	{
		id: "msg-12",
		threadId: "thread-3",
		role: "assistant",
		content:
			"The component looks good overall. Here are my suggestions:\n\n1. Extract the priority badge into a separate component\n2. Add loading states for async actions\n3. Use React.memo for better performance\n4. Add keyboard shortcuts for quick actions\n5. Consider adding drag-and-drop for moving between quadrants",
		timestamp: new Date("2026-01-12T10:16:00Z"),
	},

	// Thread 4: Habit Streak Calculation
	{
		id: "msg-13",
		threadId: "thread-4",
		role: "user",
		content: "Implement a streak calculation feature for habits.",
		timestamp: new Date("2026-01-12T16:00:00Z"),
	},
	{
		id: "msg-14",
		threadId: "thread-4",
		role: "assistant",
		content:
			"I'll create a utility function to calculate streaks from habit entries.",
		timestamp: new Date("2026-01-12T16:00:15Z"),
		toolCalls: [
			{
				id: "tool-5",
				name: "mcp_write",
				parameters: {
					filePath: "/lib/habit-utils.ts",
					content: "export function calculateStreak...",
				},
				result: { success: true },
			},
		],
	},
	{
		id: "msg-15",
		threadId: "thread-4",
		role: "assistant",
		content:
			"Done! The calculateStreak function:\n- Handles both boolean and quantity habits\n- Calculates current streak and longest streak\n- Works with missing days (allows 1-day gaps)\n- Returns detailed streak information\n\nWould you like me to add tests?",
		timestamp: new Date("2026-01-12T16:02:00Z"),
	},
	{
		id: "msg-16",
		threadId: "thread-4",
		role: "user",
		content: "Yes, add comprehensive tests including edge cases.",
		timestamp: new Date("2026-01-12T16:03:00Z"),
	},
	{
		id: "msg-17",
		threadId: "thread-4",
		role: "assistant",
		content:
			"I'll create a test file with edge cases for empty entries, single entries, perfect streaks, broken streaks, and quantity-based habits.",
		timestamp: new Date("2026-01-12T16:03:20Z"),
		toolCalls: [
			{
				id: "tool-6",
				name: "mcp_write",
				parameters: {
					filePath: "/lib/habit-utils.test.ts",
					content: 'describe("calculateStreak"...',
				},
				result: { success: true },
			},
		],
	},
	{
		id: "msg-18",
		threadId: "thread-4",
		role: "assistant",
		content:
			"Tests created! All 12 test cases are passing, including edge cases for leap years and timezone handling.",
		timestamp: new Date("2026-01-12T16:05:00Z"),
	},

	// Thread 5: Performance Optimization
	{
		id: "msg-19",
		threadId: "thread-5",
		role: "user",
		content:
			"The habit tracker is slow when loading 90 days of data. Help optimize it.",
		timestamp: new Date("2026-01-13T11:00:00Z"),
	},
	{
		id: "msg-20",
		threadId: "thread-5",
		role: "assistant",
		content: "Let me analyze the performance bottleneck.",
		timestamp: new Date("2026-01-13T11:00:15Z"),
		toolCalls: [
			{
				id: "tool-7",
				name: "mcp_read",
				parameters: { filePath: "/hooks/use-habits.ts" },
				result: { lines: 85 },
			},
			{
				id: "tool-8",
				name: "mcp_grep",
				parameters: { pattern: "map|filter|reduce", include: "use-habits.ts" },
				result: { matches: 15 },
			},
		],
	},
	{
		id: "msg-21",
		threadId: "thread-5",
		role: "assistant",
		content:
			"I found several issues:\n\n1. Re-computing derived data on every render\n2. No memoization of expensive calculations\n3. Inefficient filtering of entries\n\nI recommend:\n- Use useMemo for streak calculations\n- Implement virtual scrolling for the habit list\n- Add date-range filtering at the data layer\n- Consider pagination for historical data",
		timestamp: new Date("2026-01-13T11:01:30Z"),
	},
];

export const mockThreads: Thread[] = [
	{
		id: "thread-1",
		title: "Planning App Architecture",
		preview: "Help me plan the architecture for a task management app...",
		createdAt: new Date("2026-01-10T09:00:00Z"),
		updatedAt: new Date("2026-01-10T09:02:00Z"),
		status: "active",
		messageCount: 4,
	},
	{
		id: "thread-2",
		title: "Debugging Zero Sync",
		preview: "The Zero Sync integration is not syncing changes...",
		createdAt: new Date("2026-01-11T14:30:00Z"),
		updatedAt: new Date("2026-01-11T14:33:15Z"),
		status: "resolved",
		messageCount: 5,
	},
	{
		id: "thread-3",
		title: "UI Component Review",
		preview: "Review the TaskCard component and suggest improvements.",
		createdAt: new Date("2026-01-12T10:15:00Z"),
		updatedAt: new Date("2026-01-12T10:16:00Z"),
		status: "active",
		messageCount: 3,
	},
	{
		id: "thread-4",
		title: "Habit Streak Calculation",
		preview: "Implement a streak calculation feature for habits.",
		createdAt: new Date("2026-01-12T16:00:00Z"),
		updatedAt: new Date("2026-01-12T16:05:00Z"),
		status: "resolved",
		messageCount: 6,
	},
	{
		id: "thread-5",
		title: "Performance Optimization",
		preview: "The habit tracker is slow when loading 90 days of data...",
		createdAt: new Date("2026-01-13T11:00:00Z"),
		updatedAt: new Date("2026-01-13T11:01:30Z"),
		status: "active",
		messageCount: 3,
	},
];
