/**
 * WorkerStatusBadge - displays worker connection status
 */

import { Badge } from "@/components/ui/badge";
import type { WorkerStatus } from "@/types/worker";

interface WorkerStatusBadgeProps {
	status: WorkerStatus;
}

export function WorkerStatusBadge({ status }: WorkerStatusBadgeProps) {
	const isOnline = status === "online";

	const className = isOnline
		? "bg-green-500/20 text-green-700 dark:text-green-400 border-green-500/30"
		: "bg-red-500/20 text-red-700 dark:text-red-400 border-red-500/30";

	return (
		<Badge variant={isOnline ? "default" : "destructive"} className={className}>
			{status}
		</Badge>
	);
}
