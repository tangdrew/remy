/**
 * StatCard - Reusable dashboard stat card component
 *
 * Features:
 * - Deep module design: simple interface, handles all styling complexity internally
 * - Icon + large value + title + optional subtitle display
 * - Variant styles for different states (default, warning, success)
 * - Clickable with onClick handler for navigation
 * - Uses shadcn/ui Card components
 */

import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface StatCardProps {
	/** Icon component from lucide-react */
	icon: LucideIcon;
	/** Card title/label */
	title: string;
	/** Main stat value to display prominently */
	value: number | string;
	/** Optional subtitle text (e.g., "3 online, 12 tools") */
	subtitle?: string;
	/** Visual variant for different states */
	variant?: "default" | "warning" | "success";
	/** Click handler for navigation */
	onClick?: () => void;
}

const variantStyles = {
	default: {
		card: "hover:border-primary/50 transition-colors",
		icon: "text-muted-foreground",
		value: "text-foreground",
	},
	warning: {
		card: "border-orange-200 dark:border-orange-900/50 hover:border-orange-300 dark:hover:border-orange-800 transition-colors",
		icon: "text-orange-500",
		value: "text-orange-600 dark:text-orange-400",
	},
	success: {
		card: "border-green-200 dark:border-green-900/50 hover:border-green-300 dark:hover:border-green-800 transition-colors",
		icon: "text-green-500",
		value: "text-green-600 dark:text-green-400",
	},
};

export function StatCard({
	icon: Icon,
	title,
	value,
	subtitle,
	variant = "default",
	onClick,
}: StatCardProps) {
	const styles = variantStyles[variant];

	return (
		<Card
			className={cn(styles.card, onClick && "cursor-pointer hover:shadow-md")}
			onClick={onClick}
		>
			<CardContent className="pt-6">
				<div className="flex items-start justify-between">
					<div className="flex-1">
						<p className="text-sm font-medium text-muted-foreground mb-2">
							{title}
						</p>
						<div className={cn("text-3xl font-bold mb-1", styles.value)}>
							{value}
						</div>
						{subtitle && (
							<p className="text-xs text-muted-foreground">{subtitle}</p>
						)}
					</div>
					<div className={cn("rounded-lg p-2 bg-muted", styles.icon)}>
						<Icon className="h-5 w-5" />
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
