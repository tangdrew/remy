/**
 * CommandPalette - Global search and navigation
 * Shortcut: Cmd+K / Ctrl+K
 * Searches across threads, tasks, and habits
 */

import { useNavigate } from "@tanstack/react-router";
import {
	Activity,
	CheckSquare,
	Folder,
	MessageSquare,
	Search,
	Settings,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator,
} from "@/components/ui/command";
import { useHabits } from "@/hooks/use-habits";
import { useTasks } from "@/hooks/use-tasks";
import { useThreads } from "@/hooks/use-threads";

interface CommandPaletteProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

type SearchResultType = "thread" | "task" | "habit" | "navigation";

interface SearchResult {
	id: string;
	type: SearchResultType;
	title: string;
	subtitle?: string;
	path: string;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
	const navigate = useNavigate();
	const { threads } = useThreads();
	const { tasks } = useTasks();
	const { habits } = useHabits();
	const [search, setSearch] = useState("");

	// Reset search when dialog closes
	useEffect(() => {
		if (!open) {
			setSearch("");
		}
	}, [open]);

	// Build searchable results
	const allResults = useMemo(() => {
		const results: SearchResult[] = [];

		// Add navigation items
		results.push(
			{
				id: "nav-chat",
				type: "navigation",
				title: "Chat",
				subtitle: "View all conversations",
				path: "/chat",
			},
			{
				id: "nav-tasks",
				type: "navigation",
				title: "Tasks",
				subtitle: "Manage your tasks",
				path: "/tasks",
			},
			{
				id: "nav-habits",
				type: "navigation",
				title: "Habits",
				subtitle: "Track your habits",
				path: "/habits",
			},
			{
				id: "nav-files",
				type: "navigation",
				title: "Files",
				subtitle: "Browse files",
				path: "/files",
			},
			{
				id: "nav-settings",
				type: "navigation",
				title: "Settings",
				subtitle: "Adjust preferences",
				path: "/settings",
			},
		);

		// Add threads (only active ones)
		threads
			.filter((thread) => thread.status === "active")
			.forEach((thread) => {
				results.push({
					id: thread.id,
					type: "thread",
					title: thread.title,
					subtitle: thread.preview,
					path: `/chat/${thread.id}`,
				});
			});

		// Add tasks (only incomplete ones)
		tasks
			.filter((task) => !task.completed)
			.forEach((task) => {
				results.push({
					id: task.id,
					type: "task",
					title: task.title,
					subtitle: task.description,
					path: "/tasks",
				});
			});

		// Add habits (only non-archived)
		habits
			.filter((habit) => !habit.archived)
			.forEach((habit) => {
				results.push({
					id: habit.id,
					type: "habit",
					title: habit.name,
					subtitle: habit.unit ? `Track ${habit.unit}` : "Track daily",
					path: "/habits",
				});
			});

		return results;
	}, [threads, tasks, habits]);

	// Filter results based on search
	const filteredResults = useMemo(() => {
		if (!search) return allResults;

		const query = search.toLowerCase();
		return allResults.filter(
			(result) =>
				result.title.toLowerCase().includes(query) ||
				result.subtitle?.toLowerCase().includes(query),
		);
	}, [search, allResults]);

	// Group results by type
	const groupedResults = useMemo(() => {
		const groups = {
			navigation: filteredResults.filter((r) => r.type === "navigation"),
			threads: filteredResults.filter((r) => r.type === "thread"),
			tasks: filteredResults.filter((r) => r.type === "task"),
			habits: filteredResults.filter((r) => r.type === "habit"),
		};
		return groups;
	}, [filteredResults]);

	const handleSelect = useCallback(
		(path: string) => {
			onOpenChange(false);
			navigate({ to: path });
		},
		[navigate, onOpenChange],
	);

	const getIcon = (type: SearchResultType) => {
		switch (type) {
			case "thread":
				return MessageSquare;
			case "task":
				return CheckSquare;
			case "habit":
				return Activity;
			case "navigation":
				return Search;
			default:
				return Search;
		}
	};

	return (
		<CommandDialog open={open} onOpenChange={onOpenChange}>
			<CommandInput
				placeholder="Search threads, tasks, habits..."
				value={search}
				onValueChange={setSearch}
			/>
			<CommandList>
				<CommandEmpty>No results found.</CommandEmpty>

				{/* Navigation */}
				{groupedResults.navigation.length > 0 && (
					<>
						<CommandGroup heading="Navigation">
							{groupedResults.navigation.map((result) => {
								const Icon = getNavigationIcon(result.id);
								return (
									<CommandItem
										key={result.id}
										value={result.title}
										onSelect={() => handleSelect(result.path)}
									>
										<Icon className="mr-2" />
										<div className="flex flex-col">
											<span>{result.title}</span>
											{result.subtitle && (
												<span className="text-muted-foreground text-xs">
													{result.subtitle}
												</span>
											)}
										</div>
									</CommandItem>
								);
							})}
						</CommandGroup>
						<CommandSeparator />
					</>
				)}

				{/* Threads */}
				{groupedResults.threads.length > 0 && (
					<>
						<CommandGroup heading="Threads">
							{groupedResults.threads.map((result) => {
								const Icon = getIcon(result.type);
								return (
									<CommandItem
										key={result.id}
										value={result.title}
										onSelect={() => handleSelect(result.path)}
									>
										<Icon className="mr-2" />
										<div className="flex flex-col">
											<span>{result.title}</span>
											{result.subtitle && (
												<span className="text-muted-foreground line-clamp-1 text-xs">
													{result.subtitle}
												</span>
											)}
										</div>
									</CommandItem>
								);
							})}
						</CommandGroup>
						<CommandSeparator />
					</>
				)}

				{/* Tasks */}
				{groupedResults.tasks.length > 0 && (
					<>
						<CommandGroup heading="Tasks">
							{groupedResults.tasks.map((result) => {
								const Icon = getIcon(result.type);
								return (
									<CommandItem
										key={result.id}
										value={result.title}
										onSelect={() => handleSelect(result.path)}
									>
										<Icon className="mr-2" />
										<div className="flex flex-col">
											<span>{result.title}</span>
											{result.subtitle && (
												<span className="text-muted-foreground line-clamp-1 text-xs">
													{result.subtitle}
												</span>
											)}
										</div>
									</CommandItem>
								);
							})}
						</CommandGroup>
						<CommandSeparator />
					</>
				)}

				{/* Habits */}
				{groupedResults.habits.length > 0 && (
					<CommandGroup heading="Habits">
						{groupedResults.habits.map((result) => {
							const Icon = getIcon(result.type);
							return (
								<CommandItem
									key={result.id}
									value={result.title}
									onSelect={() => handleSelect(result.path)}
								>
									<Icon className="mr-2" />
									<div className="flex flex-col">
										<span>{result.title}</span>
										{result.subtitle && (
											<span className="text-muted-foreground line-clamp-1 text-xs">
												{result.subtitle}
											</span>
										)}
									</div>
								</CommandItem>
							);
						})}
					</CommandGroup>
				)}
			</CommandList>
		</CommandDialog>
	);
}

// Helper to get navigation icons
function getNavigationIcon(id: string) {
	switch (id) {
		case "nav-chat":
			return MessageSquare;
		case "nav-tasks":
			return CheckSquare;
		case "nav-habits":
			return Activity;
		case "nav-files":
			return Folder;
		case "nav-settings":
			return Settings;
		default:
			return Search;
	}
}
