/**
 * BulkActionBar - Floating toolbar for bulk task actions
 *
 * Appears when tasks are selected, provides quick actions:
 * - Move to status (Today, Anytime, Someday, etc.)
 * - Delete selected tasks
 * - Clear selection
 */

import {
	Calendar,
	Clock,
	Inbox,
	Layers,
	Star,
	Trash2,
	X,
	Archive,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TaskStatus } from "@/types/task";

interface BulkActionBarProps {
	selectedCount: number;
	onMoveToStatus: (status: TaskStatus) => void;
	onDelete: () => void;
	onClearSelection: () => void;
}

export function BulkActionBar({
	selectedCount,
	onMoveToStatus,
	onDelete,
	onClearSelection,
}: BulkActionBarProps) {
	if (selectedCount === 0) return null;

	return (
		<div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50">
			<div className="flex items-center gap-2 bg-background border rounded-lg shadow-lg px-4 py-2">
				<span className="text-sm font-medium pr-2 border-r">
					{selectedCount} selected
				</span>

				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button variant="ghost" size="sm" className="gap-1.5">
							Move to...
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="center">
						<DropdownMenuItem onClick={() => onMoveToStatus("inbox")}>
							<Inbox className="h-4 w-4 mr-2 text-blue-500" />
							Inbox
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => onMoveToStatus("today")}>
							<Star className="h-4 w-4 mr-2 text-yellow-500" />
							Today
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => onMoveToStatus("upcoming")}>
							<Calendar className="h-4 w-4 mr-2 text-red-500" />
							Upcoming
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={() => onMoveToStatus("anytime")}>
							<Layers className="h-4 w-4 mr-2 text-emerald-500" />
							Anytime
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => onMoveToStatus("someday")}>
							<Archive className="h-4 w-4 mr-2 text-amber-500" />
							Someday
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => onMoveToStatus("waiting")}>
							<Clock className="h-4 w-4 mr-2 text-purple-500" />
							Waiting
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>

				<Button
					variant="ghost"
					size="sm"
					className="gap-1.5 text-destructive hover:text-destructive"
					onClick={onDelete}
				>
					<Trash2 className="h-4 w-4" />
					Delete
				</Button>

				<Button
					variant="ghost"
					size="icon"
					className="h-8 w-8 ml-1"
					onClick={onClearSelection}
				>
					<X className="h-4 w-4" />
				</Button>
			</div>
		</div>
	);
}
