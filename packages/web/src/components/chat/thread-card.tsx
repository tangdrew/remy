/**
 * ThreadCard component
 * Reusable card component for displaying thread information
 * Used in thread list views with status badges, preview text, and metadata
 */

import type { Thread } from "@remy/core";
import { formatDistanceToNow } from "date-fns";
import { MessageSquare, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { cn } from "../../lib/utils";
import { Badge } from "../ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../ui/dropdown-menu";

export interface ThreadCardProps {
	thread: Thread;
	preview?: string;
	messageCount?: number;
	isSelected?: boolean;
	onClick?: () => void;
	onRename?: (threadId: string, newTitle: string) => void;
	onDelete?: (threadId: string) => void;
	onArchive?: (threadId: string) => void;
	className?: string;
}

/**
 * Format a date as a relative time string (e.g., "2h ago", "3d ago")
 */
function formatRelativeTime(date: Date): string {
	if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
		return "";
	}
	try {
		return formatDistanceToNow(date, { addSuffix: true })
			.replace("about ", "")
			.replace(" hours", "h")
			.replace(" hour", "h")
			.replace(" minutes", "m")
			.replace(" minute", "m")
			.replace(" days", "d")
			.replace(" day", "d")
			.replace("less than a minute", "now");
	} catch {
		return "";
	}
}

/**
 * Get badge variant for thread status
 */
function getStatusBadgeVariant(
	status: Thread["status"],
): "default" | "secondary" | "destructive" | "outline" {
	switch (status) {
		case "active":
			return "default";
		case "completed":
			return "secondary";
		case "error":
			return "destructive";
		case "cancelled":
			return "outline";
		default:
			return "secondary";
	}
}

/**
 * ThreadCard - Display a thread summary card
 *
 * Simple interface for displaying thread information with actions.
 * Deep implementation handles status badges, formatting, and dropdown menus.
 */
export function ThreadCard({
	thread,
	preview,
	messageCount = 0,
	isSelected = false,
	onClick,
	onRename,
	onDelete,
	onArchive,
	className,
}: ThreadCardProps) {
	const [isMenuOpen, setIsMenuOpen] = useState(false);

	const handleRename = () => {
		const newTitle = window.prompt("Enter new thread title:", thread.title || "");
		if (newTitle && newTitle.trim() !== thread.title) {
			onRename?.(thread.id, newTitle.trim());
		}
	};

	const handleArchive = () => {
		onArchive?.(thread.id);
	};

	const handleDelete = () => {
		if (window.confirm("Are you sure you want to delete this thread?")) {
			onDelete?.(thread.id);
		}
	};

	return (
		<Card
			className={cn(
				"group transition-all duration-200 cursor-pointer",
				"hover:shadow-md hover:border-border/60",
				isSelected && "border-primary shadow-sm",
				className,
			)}
			onClick={onClick}
		>
			<CardHeader className="pb-3">
				<div className="flex items-start justify-between gap-2">
					<CardTitle className="text-base font-medium leading-tight flex-1">
						{thread.title || "Untitled Thread"}
					</CardTitle>

					{/* Actions dropdown */}
					<DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
						<DropdownMenuTrigger asChild>
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									setIsMenuOpen(true);
								}}
								className={cn(
									"p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity",
									"hover:bg-accent hover:text-foreground",
									"focus:opacity-100 focus:outline-none",
									isMenuOpen && "opacity-100",
								)}
							>
								<MoreHorizontal className="w-4 h-4 text-muted-foreground" />
							</button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" className="w-40">
							{onRename && (
								<DropdownMenuItem
									onSelect={(e) => {
										e.preventDefault();
										handleRename();
									}}
								>
									<Pencil className="w-4 h-4 mr-2" />
									Rename
								</DropdownMenuItem>
							)}
							{onArchive && thread.status === "active" && (
								<DropdownMenuItem onSelect={handleArchive}>
									Archive
								</DropdownMenuItem>
							)}
							{onDelete && (
								<DropdownMenuItem
									onSelect={handleDelete}
									className="text-destructive focus:text-destructive"
								>
									<Trash2 className="w-4 h-4 mr-2" />
									Delete
								</DropdownMenuItem>
							)}
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</CardHeader>

			<CardContent className="pt-0 space-y-3">
				{/* Preview text */}
				{preview && (
					<p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
						{preview}
					</p>
				)}

				{/* Metadata row */}
				<div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
					<div className="flex items-center gap-2">
						{/* Message count */}
						{messageCount > 0 && (
							<div className="flex items-center gap-1">
								<MessageSquare className="w-3.5 h-3.5" />
								<span>{messageCount} msgs</span>
							</div>
						)}

						{/* Status badge */}
						{thread.status !== "active" && (
							<Badge variant={getStatusBadgeVariant(thread.status)} className="text-[10px] px-1.5 py-0">
								{thread.status}
							</Badge>
						)}
					</div>

					{/* Timestamp */}
					<span>{formatRelativeTime(thread.updatedAt)}</span>
				</div>
			</CardContent>
		</Card>
	);
}
