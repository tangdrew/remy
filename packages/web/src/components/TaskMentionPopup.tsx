import type { TaskState } from "@remy/core/state/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useTasks } from "@/store";
import {
	Popover,
	PopoverContent,
	PopoverAnchor,
} from "@/components/ui/popover";

function usePrevious<T>(value: T): T | undefined {
	const ref = useRef<T | undefined>(undefined);
	useEffect(() => {
		ref.current = value;
	});
	return ref.current;
}

interface TaskMentionPopupProps {
	query: string;
	open: boolean;
	onSelect: (task: TaskState) => void;
	onClose: () => void;
}

export function TaskMentionPopup({
	query,
	open,
	onSelect,
	onClose,
}: TaskMentionPopupProps) {
	const allTasks = useTasks();
	const [selectedIndex, setSelectedIndex] = useState(0);

	// Filter locally - active tasks matching query
	const filteredTasks = useMemo(() => {
		const q = query.toLowerCase();
		return allTasks
			.filter(
				(t) =>
					t.status !== "done" &&
					t.status !== "cancelled" &&
					t.title.toLowerCase().includes(q),
			)
			.slice(0, 8);
	}, [allTasks, query]);

	// Reset selection when query changes
	const prevQuery = usePrevious(query);
	if (prevQuery !== query && selectedIndex !== 0) {
		setSelectedIndex(0);
	}

	// Keyboard navigation
	useEffect(() => {
		if (!open) return;

		const handleKeyDown = (e: KeyboardEvent) => {
			switch (e.key) {
				case "ArrowDown":
					e.preventDefault();
					e.stopPropagation();
					setSelectedIndex((i) => Math.min(i + 1, filteredTasks.length - 1));
					break;
				case "ArrowUp":
					e.preventDefault();
					e.stopPropagation();
					setSelectedIndex((i) => Math.max(i - 1, 0));
					break;
				case "Enter":
					e.preventDefault();
					e.stopPropagation();
					if (filteredTasks[selectedIndex]) {
						onSelect(filteredTasks[selectedIndex]);
					}
					break;
				case "Escape":
					e.preventDefault();
					e.stopPropagation();
					onClose();
					break;
			}
		};

		window.addEventListener("keydown", handleKeyDown, true);
		return () => window.removeEventListener("keydown", handleKeyDown, true);
	}, [open, filteredTasks, selectedIndex, onSelect, onClose]);

	return (
		<Popover open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
			{/* Invisible anchor positioned at bottom of parent */}
			<PopoverAnchor asChild>
				<div className="absolute bottom-full left-0 w-0 h-0" />
			</PopoverAnchor>
			<PopoverContent
				side="top"
				align="start"
				sideOffset={8}
				className="w-80 max-h-64 overflow-y-auto p-1"
				onOpenAutoFocus={(e) => e.preventDefault()}
			>
				{filteredTasks.length === 0 ? (
					<div className="p-2 text-sm text-muted-foreground">
						No tasks found
					</div>
				) : (
					filteredTasks.map((task, i) => (
						<button
							key={task.id}
							className={cn(
								"w-full text-left px-3 py-2 rounded-sm hover:bg-accent transition-colors",
								i === selectedIndex && "bg-accent",
							)}
							onClick={() => onSelect(task)}
							onPointerDown={(e) => e.preventDefault()}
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
					))
				)}
			</PopoverContent>
		</Popover>
	);
}
