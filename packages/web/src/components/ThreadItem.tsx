/**
 * ThreadItem component
 * Displays a single thread in the sidebar list with Linear-inspired design
 */

import type { Thread } from "@remy/core";
import { formatDistanceToNow } from "date-fns";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "./ui/dropdown-menu";

interface ThreadItemProps {
	thread: Thread;
	isSelected?: boolean;
	onSelect: (threadId: string) => void;
	onRename?: (threadId: string) => void;
	onDelete?: (threadId: string) => void;
}

export function ThreadItem({
	thread,
	isSelected,
	onSelect,
	onRename,
	onDelete,
}: ThreadItemProps) {
	const [isHovered, setIsHovered] = useState(false);

	const formatDate = (date: Date) => {
		// Guard against invalid dates
		if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
			console.warn("[ThreadItem] Invalid date:", date);
			return "Unknown";
		}

		try {
			return formatDistanceToNow(date, { addSuffix: true });
		} catch (error) {
			console.warn("[ThreadItem] Error formatting date:", error);
			return "Unknown";
		}
	};

	const getStatusBadgeVariant = (
		status: string,
	): "default" | "secondary" | "destructive" | "outline" => {
		switch (status) {
			case "active":
				return "default"; // violet
			case "completed":
				return "secondary"; // green via custom styling
			case "error":
				return "destructive"; // red
			case "cancelled":
				return "outline"; // muted
			default:
				return "default";
		}
	};

	const handleMenuAction = (
		e: React.MouseEvent,
		action: "rename" | "delete",
	) => {
		e.stopPropagation();
		if (action === "rename") {
			onRename?.(thread.id);
		} else if (action === "delete") {
			onDelete?.(thread.id);
		}
	};

	return (
		<div
			className="relative group"
			onMouseEnter={() => setIsHovered(true)}
			onMouseLeave={() => setIsHovered(false)}
		>
			<button
				type="button"
				onClick={() => onSelect(thread.id)}
				className={cn(
					"w-full px-3 py-2 text-left rounded-md transition-all",
					"hover:bg-accent/50",
					"focus:outline-none focus-visible:ring-1 focus-visible:ring-ring",
					"border-l-2 border-transparent",
					isSelected &&
						"bg-accent/30 border-l-violet-500 dark:border-l-violet-400",
					"relative",
				)}
			>
				<div className="flex items-start justify-between gap-2">
					<div className="flex-1 min-w-0">
						<div className="flex items-center gap-2 mb-1">
							<span className="font-medium text-sm truncate">
								{thread.title || "Untitled Thread"}
							</span>
							<Badge
								variant={getStatusBadgeVariant(thread.status)}
								className={cn(
									"text-[10px] px-1.5 py-0 h-4 font-normal",
									thread.status === "completed" &&
										"bg-green-500/10 text-green-600 dark:text-green-400 hover:bg-green-500/20",
								)}
							>
								{thread.status}
							</Badge>
						</div>
						<div className="flex items-center gap-1.5 text-xs text-muted-foreground">
							<span>{formatDate(thread.createdAt)}</span>
							{thread.sourceType && (
								<>
									<span>•</span>
									<span className="capitalize">{thread.sourceType}</span>
								</>
							)}
						</div>
					</div>

					{/* Actions dropdown - visible on hover */}
					{isHovered && (
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<button
									type="button"
									onClick={(e) => e.stopPropagation()}
									className="flex-shrink-0 p-1 rounded hover:bg-accent transition-colors"
								>
									<MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
								</button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" className="w-40">
								<DropdownMenuItem
									onClick={(e) => handleMenuAction(e, "rename")}
								>
									<Pencil className="w-3.5 h-3.5 mr-2" />
									Rename
								</DropdownMenuItem>
								<DropdownMenuItem
									onClick={(e) => handleMenuAction(e, "delete")}
									className="text-destructive focus:text-destructive"
								>
									<Trash2 className="w-3.5 h-3.5 mr-2" />
									Delete
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					)}
				</div>
			</button>
		</div>
	);
}
