import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton loader for thread list items
 */
export function ThreadListSkeleton({ count = 5 }: { count?: number }) {
	return (
		<div className="space-y-2 p-4">
			{Array.from({ length: count }, (_, i) => `thread-skeleton-${i}`).map(
				(id) => (
					<div key={id} className="border rounded-lg p-3 space-y-2">
						<div className="flex items-center gap-2">
							<Skeleton className="h-4 w-4 rounded-full" />
							<Skeleton className="h-4 w-32" />
							<Skeleton className="h-3 w-16 ml-auto" />
						</div>
						<Skeleton className="h-3 w-full" />
						<Skeleton className="h-3 w-3/4" />
					</div>
				),
			)}
		</div>
	);
}

/**
 * Skeleton loader for individual messages in chat
 */
export function MessageSkeleton({ count = 3 }: { count?: number }) {
	return (
		<div className="space-y-4 p-4">
			{Array.from({ length: count }, (_, i) => ({
				id: `message-skeleton-${i}`,
				index: i,
			})).map(({ id, index }) => (
				<div
					key={id}
					className={`flex ${index % 2 === 0 ? "justify-start" : "justify-end"}`}
				>
					<div
						className={`max-w-[80%] rounded-lg p-3 space-y-2 ${
							index % 2 === 0 ? "bg-muted" : "bg-primary/10"
						}`}
					>
						<Skeleton className="h-4 w-48" />
						<Skeleton className="h-4 w-64" />
						<Skeleton className="h-4 w-56" />
					</div>
				</div>
			))}
		</div>
	);
}

/**
 * Skeleton loader for worker cards
 */
export function WorkerCardSkeleton({ count = 3 }: { count?: number }) {
	return (
		<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
			{Array.from({ length: count }, (_, i) => `worker-skeleton-${i}`).map(
				(id) => (
					<div key={id} className="border rounded-lg p-4 space-y-3">
						<div className="flex items-center gap-2">
							<Skeleton className="h-5 w-5" />
							<Skeleton className="h-5 w-32" />
							<Skeleton className="h-4 w-4 rounded-full ml-auto" />
						</div>
						<Skeleton className="h-4 w-28" />
						<Skeleton className="h-3 w-40" />
						<div className="space-y-1">
							<Skeleton className="h-3 w-16" />
							<div className="flex flex-wrap gap-1">
								<Skeleton className="h-5 w-16 rounded" />
								<Skeleton className="h-5 w-20 rounded" />
								<Skeleton className="h-5 w-14 rounded" />
							</div>
						</div>
					</div>
				),
			)}
		</div>
	);
}

/**
 * Connection status banner component
 */
export function ConnectionStatusBanner({
	status,
}: {
	status: "connected" | "disconnected" | "reconnecting";
}) {
	if (status === "connected") return null;

	const statusConfig = {
		disconnected: {
			bgColor: "bg-destructive",
			textColor: "text-destructive-foreground",
			message: "Disconnected from server",
		},
		reconnecting: {
			bgColor: "bg-warning",
			textColor: "text-warning-foreground",
			message: "Reconnecting to server...",
		},
	};

	const config = statusConfig[status];

	return (
		<div
			className={`${config.bgColor} ${config.textColor} px-4 py-2 text-sm text-center font-medium`}
		>
			{config.message}
		</div>
	);
}

/**
 * Offline indicator component
 */
export function OfflineIndicator({ isOffline }: { isOffline: boolean }) {
	if (!isOffline) return null;

	return (
		<div className="fixed bottom-4 right-4 bg-destructive text-destructive-foreground px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 z-50">
			<div className="h-2 w-2 rounded-full bg-destructive-foreground animate-pulse" />
			<span className="text-sm font-medium">You are offline</span>
		</div>
	);
}

/**
 * Generic loading indicator with message
 */
export function LoadingIndicator({
	message = "Loading...",
}: {
	message?: string;
}) {
	return (
		<div className="flex items-center justify-center p-8 space-x-2">
			<div className="h-4 w-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
			<span className="text-sm text-muted-foreground">{message}</span>
		</div>
	);
}
