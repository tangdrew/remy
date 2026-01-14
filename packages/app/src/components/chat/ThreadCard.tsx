/**
 * ThreadCard - Display thread with preview, timestamp, and actions
 */

import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { Archive, MoreVertical, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Thread } from "@/types/thread";

interface ThreadCardProps {
	thread: Thread;
	onArchive: (threadId: string) => void;
	onDelete: (threadId: string) => void;
}

export function ThreadCard({ thread, onArchive, onDelete }: ThreadCardProps) {
	return (
		<Link
			to="/chat/$threadId"
			params={{ threadId: thread.id }}
			className="block group"
		>
			<div className="flex items-start justify-between gap-3 p-3 -mx-3 rounded-md hover:bg-sidebar-accent transition-colors cursor-pointer group-hover:border-transparent">
				<div className="flex-1 min-w-0">
					<div className="flex items-center gap-2 mb-1.5">
						<h3 className="font-medium text-sm truncate text-foreground group-hover:text-accent-foreground">
							{thread.title || "Untitled Conversation"}
						</h3>
						<Badge
							variant="outline"
							className="flex-shrink-0 text-[10px] h-5 px-1.5 font-normal border-border/50 bg-background/50"
						>
							{thread.status}
						</Badge>
					</div>

					<p className="text-xs text-muted-foreground line-clamp-1 mb-1.5 font-normal">
						{thread.preview}
					</p>

					<div className="flex items-center gap-3 text-[10px] text-muted-foreground font-mono opacity-80">
						<span>
							{formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
						</span>
						<span>•</span>
						<span>{thread.messageCount} msgs</span>
					</div>
				</div>

				<DropdownMenu>
					<DropdownMenuTrigger asChild onClick={(e) => e.preventDefault()}>
						<Button
							variant="ghost"
							size="sm"
							className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
						>
							<MoreVertical className="h-3.5 w-3.5" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" className="w-40">
						<DropdownMenuItem
							onClick={(e) => {
								e.preventDefault();
								onArchive(thread.id);
							}}
							className="text-xs"
						>
							<Archive className="h-3.5 w-3.5 mr-2" />
							Archive
						</DropdownMenuItem>
						<DropdownMenuItem
							onClick={(e) => {
								e.preventDefault();
								onDelete(thread.id);
							}}
							className="text-destructive text-xs"
						>
							<Trash2 className="h-3.5 w-3.5 mr-2" />
							Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
			<div className="h-px bg-border/40 my-1 group-last:hidden" />
		</Link>
	);
}
