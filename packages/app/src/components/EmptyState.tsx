/**
 * EmptyState component for showing when no data is available
 * Reusable across chat, tasks, habits, etc.
 */

import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface EmptyStateProps {
	icon: LucideIcon;
	title: string;
	description: string;
	action?: {
		label: string;
		onClick: () => void;
	};
}

export function EmptyState({
	icon: Icon,
	title,
	description,
	action,
}: EmptyStateProps) {
	return (
		<Card className="flex flex-col items-center justify-center p-12 text-center">
			<div className="bg-muted mb-4 rounded-full p-4">
				<Icon className="text-muted-foreground h-8 w-8" />
			</div>
			<h3 className="mb-2 text-lg font-semibold">{title}</h3>
			<p className="text-muted-foreground mb-6 max-w-sm text-sm">
				{description}
			</p>
			{action && (
				<Button onClick={action.onClick} size="default">
					{action.label}
				</Button>
			)}
		</Card>
	);
}
