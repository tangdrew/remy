/**
 * ThreadCard - Clickable card showing thread status
 */

import { Loader2, Pause, CheckCircle, Clock, XCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Thread } from "@/types/thread";

interface ThreadCardProps {
	thread: Thread;
	isSelected: boolean;
	onClick: () => void;
}

const statusConfig = {
	active: {
		icon: Loader2,
		iconClass: "text-blue-500 animate-spin",
		cardClass: "border-blue-200 dark:border-blue-900",
	},
	waiting: {
		icon: Pause,
		iconClass: "text-orange-500",
		cardClass: "border-orange-200 dark:border-orange-900",
	},
	resolved: {
		icon: CheckCircle,
		iconClass: "text-green-500",
		cardClass: "border-green-200/50 dark:border-green-900/50",
	},
	archived: {
		icon: CheckCircle,
		iconClass: "text-muted-foreground",
		cardClass: "opacity-60",
	},
	planning: {
		icon: Clock,
		iconClass: "text-blue-600",
		cardClass: "border-blue-200 dark:border-blue-900",
	},
	failed: {
		icon: XCircle,
		iconClass: "text-red-500",
		cardClass: "border-red-200 dark:border-red-900",
	},
};

export function ThreadCard({ thread, isSelected, onClick }: ThreadCardProps) {
	const config = statusConfig[thread.status] || statusConfig.active;
	const Icon = config.icon;

	return (
		<Card
			className={cn(
				"p-3 cursor-pointer transition-all hover:shadow-md",
				config.cardClass,
				isSelected && "ring-2 ring-primary shadow-md",
			)}
			onClick={onClick}
		>
			<div className="flex items-start gap-2">
				<Icon
					className={cn("h-4 w-4 mt-0.5 flex-shrink-0", config.iconClass)}
				/>
				<div className="flex-1 min-w-0">
					<h4 className="font-medium text-sm truncate">{thread.title}</h4>

					{thread.status === "waiting" && thread.waitingReason && (
						<p className="text-xs text-orange-600 dark:text-orange-400 mt-1 line-clamp-2">
							{thread.waitingReason}
						</p>
					)}

					<p className="text-xs text-muted-foreground mt-1">
						{formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
					</p>
				</div>
			</div>
		</Card>
	);
}
