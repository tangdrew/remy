/**
 * Skeleton loading components for various card types
 * Uses shimmer animation for better loading UX
 */

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// Base skeleton component with shimmer effect
function Skeleton({ className }: { className?: string }) {
	return (
		<div
			className={cn(
				"bg-muted relative overflow-hidden rounded-md",
				"before:absolute before:inset-0 before:-translate-x-full before:animate-[shimmer_2s_infinite]",
				"before:bg-gradient-to-r before:from-transparent before:via-white/10 before:to-transparent",
				className,
			)}
		/>
	);
}

export function ThreadCardSkeleton() {
	return (
		<Card className="p-4">
			<div className="space-y-3">
				<div className="flex items-start justify-between">
					<Skeleton className="h-5 w-2/3" />
					<Skeleton className="h-4 w-16" />
				</div>
				<Skeleton className="h-4 w-full" />
				<Skeleton className="h-4 w-4/5" />
				<div className="flex items-center gap-2 pt-2">
					<Skeleton className="h-4 w-4 rounded-full" />
					<Skeleton className="h-3 w-20" />
				</div>
			</div>
		</Card>
	);
}

export function TaskCardSkeleton() {
	return (
		<Card className="p-4">
			<div className="space-y-3">
				<div className="flex items-start gap-3">
					<Skeleton className="mt-1 h-4 w-4 rounded" />
					<div className="flex-1 space-y-2">
						<Skeleton className="h-5 w-3/4" />
						<Skeleton className="h-4 w-full" />
					</div>
				</div>
				<div className="flex items-center gap-2">
					<Skeleton className="h-5 w-16 rounded-full" />
					<Skeleton className="h-5 w-20 rounded-full" />
				</div>
			</div>
		</Card>
	);
}

export function HabitCardSkeleton() {
	return (
		<Card className="p-4">
			<div className="space-y-3">
				<div className="flex items-center justify-between">
					<Skeleton className="h-5 w-1/2" />
					<Skeleton className="h-4 w-20" />
				</div>
				<div className="grid grid-cols-7 gap-2">
					{Array.from({ length: 7 }, (_, i) => (
						<Skeleton
							key={`habit-day-${i + 1}`}
							className="aspect-square rounded"
						/>
					))}
				</div>
			</div>
		</Card>
	);
}
