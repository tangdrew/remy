import { createFileRoute, Link } from "@tanstack/react-router";
import {
	Activity,
	Clock,
	Keyboard,
	MessageSquare,
	PlusIcon,
	Zap,
} from "lucide-react";
import { useCallback, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { useThreads } from "@/hooks/useThreads";
import { useWorkers } from "@/hooks/useWorkers";
import { clientConfig } from "@/lib/config";
import { useLiveStoreReady } from "@/store";

export const Route = createFileRoute("/")({
	component: Dashboard,
});

function Dashboard() {
	const isReady = useLiveStoreReady();

	// Show loading state during SSR or while store is initializing
	if (!isReady) {
		return <DashboardSkeleton />;
	}

	return <DashboardContent />;
}

function DashboardContent() {
	const [isCreating, setIsCreating] = useState(false);
	const threads = useThreads();
	const workers = useWorkers();

	// Get recent threads (last 5)
	const recentThreads = threads.slice(0, 5);

	// Calculate stats
	const activeThreads = threads.filter((t) => t.status === "active").length;
	const onlineWorkers = workers.filter((w) => w.status === "online").length;

	const handleNewThread = useCallback(async () => {
		if (isCreating) return;

		setIsCreating(true);
		try {
			const res = await fetch(
				`${clientConfig.hubUrl}/clients/${clientConfig.clientId}/commands`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						type: "message.send",
						content: "",
					}),
				},
			);

			if (!res.ok) {
				throw new Error(`Failed to create thread: ${res.status}`);
			}
		} catch (error) {
			console.error("Failed to create thread:", error);
		} finally {
			setIsCreating(false);
		}
	}, [isCreating]);

	return (
		<div className="p-8 max-w-6xl mx-auto">
			<div className="mb-8">
				<h1 className="text-4xl font-bold mb-2">Welcome to Remy</h1>
				<p className="text-muted-foreground text-lg">
					Your AI-powered development assistant
				</p>
			</div>

			{/* Prominent New Thread Button */}
			<Button
				size="lg"
				className="w-full mb-8 h-14 text-lg"
				onClick={handleNewThread}
				disabled={isCreating}
			>
				<PlusIcon className="w-5 h-5 mr-2" />
				{isCreating ? "Creating Thread..." : "Start New Thread"}
			</Button>

			{/* Grid Layout */}
			<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
				{/* Recent Threads */}
				<Card className="md:col-span-2">
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<MessageSquare className="w-5 h-5" />
							Recent Threads
						</CardTitle>
						<CardDescription>Your last 5 conversation threads</CardDescription>
					</CardHeader>
					<CardContent>
						{recentThreads.length === 0 ? (
							<p className="text-sm text-muted-foreground py-4">
								No threads yet. Click "Start New Thread" to begin.
							</p>
						) : (
							<div className="space-y-2">
								{recentThreads.map((thread) => (
									<Link
										key={thread.id}
										to="/threads/$threadId"
										params={{ threadId: thread.id }}
										className="flex items-center justify-between p-3 rounded-lg hover:bg-accent transition-colors border"
									>
										<div className="flex items-center gap-3 min-w-0">
											<MessageSquare className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
											<div className="min-w-0">
												<p className="font-medium truncate">
													{thread.title || "Untitled Thread"}
												</p>
												<p className="text-xs text-muted-foreground">
													{formatRelativeTime(thread.updatedAt)}
												</p>
											</div>
										</div>
										<Badge
											variant={
												thread.status === "active"
													? "default"
													: thread.status === "error"
														? "destructive"
														: "secondary"
											}
										>
											{thread.status}
										</Badge>
									</Link>
								))}
							</div>
						)}
					</CardContent>
				</Card>

				{/* Quick Stats */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Activity className="w-5 h-5" />
							Quick Stats
						</CardTitle>
						<CardDescription>Overview of your workspace</CardDescription>
					</CardHeader>
					<CardContent>
						<div className="space-y-4">
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-2">
									<MessageSquare className="w-4 h-4 text-muted-foreground" />
									<span className="text-sm">Total Threads</span>
								</div>
								<span className="text-2xl font-bold">{threads.length}</span>
							</div>
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-2">
									<Zap className="w-4 h-4 text-muted-foreground" />
									<span className="text-sm">Active Threads</span>
								</div>
								<span className="text-2xl font-bold">{activeThreads}</span>
							</div>
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-2">
									<Activity className="w-4 h-4 text-muted-foreground" />
									<span className="text-sm">Online Workers</span>
								</div>
								<span className="text-2xl font-bold">{onlineWorkers}</span>
							</div>
						</div>
					</CardContent>
				</Card>

				{/* Active Workers */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Activity className="w-5 h-5" />
							Active Workers
						</CardTitle>
						<CardDescription>Currently connected workers</CardDescription>
					</CardHeader>
					<CardContent>
						{workers.length === 0 ? (
							<p className="text-sm text-muted-foreground py-4">
								No workers connected
							</p>
						) : (
							<div className="space-y-3">
								{workers.slice(0, 5).map((worker) => (
									<div
										key={worker.id}
										className="flex items-center justify-between p-2 rounded-lg border"
									>
										<div className="min-w-0">
											<p className="font-medium text-sm truncate">
												{worker.name || worker.id}
											</p>
											{worker.lastHeartbeat && (
												<p className="text-xs text-muted-foreground">
													<Clock className="w-3 h-3 inline mr-1" />
													{formatRelativeTime(worker.lastHeartbeat)}
												</p>
											)}
										</div>
										<Badge
											variant={
												worker.status === "online"
													? "default"
													: worker.status === "busy"
														? "secondary"
														: "outline"
											}
										>
											{worker.status}
										</Badge>
									</div>
								))}
							</div>
						)}
					</CardContent>
				</Card>

				{/* Keyboard Shortcuts */}
				<Card className="md:col-span-2">
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Keyboard className="w-5 h-5" />
							Keyboard Shortcuts
						</CardTitle>
						<CardDescription>
							Quick actions to boost your workflow
						</CardDescription>
					</CardHeader>
					<CardContent>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
							<ShortcutItem keys={["Cmd", "K"]} action="Open command palette" />
							<ShortcutItem keys={["Cmd", "N"]} action="New thread" />
							<ShortcutItem keys={["Cmd", "/"]} action="Toggle sidebar" />
							<ShortcutItem keys={["Esc"]} action="Close dialog" />
							<ShortcutItem keys={["↑", "↓"]} action="Navigate threads" />
							<ShortcutItem keys={["Enter"]} action="Send message" />
						</div>
					</CardContent>
				</Card>
			</div>
		</div>
	);
}

function ShortcutItem({ keys, action }: { keys: string[]; action: string }) {
	return (
		<div className="flex items-center justify-between">
			<span className="text-sm text-muted-foreground">{action}</span>
			<div className="flex gap-1">
				{keys.map((key) => (
					<kbd
						key={`${action}-${key}`}
						className="px-2 py-1 text-xs font-semibold text-foreground bg-muted border rounded"
					>
						{key}
					</kbd>
				))}
			</div>
		</div>
	);
}

function formatRelativeTime(date: Date): string {
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffMins = Math.floor(diffMs / 60000);
	const diffHours = Math.floor(diffMs / 3600000);
	const diffDays = Math.floor(diffMs / 86400000);

	if (diffMins < 1) return "just now";
	if (diffMins < 60) return `${diffMins}m ago`;
	if (diffHours < 24) return `${diffHours}h ago`;
	if (diffDays < 7) return `${diffDays}d ago`;
	return date.toLocaleDateString();
}

/**
 * Skeleton loading state for Dashboard during SSR
 */
function DashboardSkeleton() {
	return (
		<div className="p-8 max-w-6xl mx-auto">
			<div className="mb-8">
				<h1 className="text-4xl font-bold mb-2">Welcome to Remy</h1>
				<p className="text-muted-foreground text-lg">
					Your AI-powered development assistant
				</p>
			</div>

			{/* Disabled button during loading */}
			<Button size="lg" className="w-full mb-8 h-14 text-lg" disabled>
				<PlusIcon className="w-5 h-5 mr-2" />
				Loading...
			</Button>

			{/* Grid Layout with skeleton cards */}
			<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
				<Card className="md:col-span-2">
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<MessageSquare className="w-5 h-5" />
							Recent Threads
						</CardTitle>
						<CardDescription>Loading...</CardDescription>
					</CardHeader>
					<CardContent>
						<div className="h-24 flex items-center justify-center">
							<p className="text-sm text-muted-foreground">Loading threads...</p>
						</div>
					</CardContent>
				</Card>
			</div>
		</div>
	);
}
