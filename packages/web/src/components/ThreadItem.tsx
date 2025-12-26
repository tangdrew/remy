/**
 * ThreadItem component
 * Displays a single thread in the sidebar list
 */

import type { Thread } from "@remy/core";
import { cn } from "../lib/utils";

interface ThreadItemProps {
	thread: Thread;
	isSelected?: boolean;
	onSelect: (threadId: string) => void;
}

export function ThreadItem({ thread, isSelected, onSelect }: ThreadItemProps) {
	const formatDate = (date: Date) => {
		// Guard against invalid dates
		if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
			console.warn("[ThreadItem] Invalid date:", date);
			return "Unknown";
		}
		
		const now = new Date();
		const diff = now.getTime() - date.getTime();
		const days = Math.floor(diff / (1000 * 60 * 60 * 24));

		if (days === 0) {
			const hours = Math.floor(diff / (1000 * 60 * 60));
			if (hours === 0) {
				const minutes = Math.floor(diff / (1000 * 60));
				return minutes === 0 ? "Just now" : `${minutes}m ago`;
			}
			return `${hours}h ago`;
		}
		if (days === 1) return "Yesterday";
		if (days < 7) return `${days}d ago`;
		return date.toLocaleDateString();
	};

	return (
		<button
			type="button"
			onClick={() => onSelect(thread.id)}
			className={cn(
				"w-full px-3 py-2 text-left rounded-lg transition-colors",
				"hover:bg-accent hover:text-accent-foreground",
				"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
				isSelected && "bg-accent text-accent-foreground",
			)}
		>
			<div className="flex flex-col gap-1">
				<div className="flex items-center justify-between gap-2">
					<span className="font-medium text-sm truncate">
						{thread.title || "Untitled Thread"}
					</span>
					<span
						className={cn(
							"flex-shrink-0 text-xs px-1.5 py-0.5 rounded",
							thread.status === "active" && "bg-green-100 text-green-700",
							thread.status === "completed" && "bg-blue-100 text-blue-700",
							thread.status === "error" && "bg-red-100 text-red-700",
							thread.status === "cancelled" && "bg-gray-100 text-gray-700",
						)}
					>
						{thread.status}
					</span>
				</div>
				<div className="flex items-center gap-2 text-xs text-muted-foreground">
					<span>{formatDate(thread.createdAt)}</span>
					{thread.sourceType && (
						<>
							<span>•</span>
							<span className="capitalize">{thread.sourceType}</span>
						</>
					)}
				</div>
			</div>
		</button>
	);
}
