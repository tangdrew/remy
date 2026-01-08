/**
 * TaskStatusBadge - Display task status with appropriate styling
 */

import { Badge } from "@/components/ui/badge";
import type { Task } from "@remy/core/types/task";

interface TaskStatusBadgeProps {
	status: Task["status"];
	className?: string;
}

const statusConfig: Record<
	Task["status"],
	{ label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
	inbox: { label: "Inbox", variant: "outline" },
	todo: { label: "To Do", variant: "secondary" },
	in_progress: { label: "In Progress", variant: "default" },
	done: { label: "Done", variant: "secondary" },
	cancelled: { label: "Cancelled", variant: "outline" },
};

export function TaskStatusBadge({ status, className }: TaskStatusBadgeProps) {
	const config = statusConfig[status];

	return (
		<Badge variant={config.variant} className={className}>
			{config.label}
		</Badge>
	);
}
