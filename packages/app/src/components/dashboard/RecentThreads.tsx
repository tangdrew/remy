/**
 * RecentThreads - Dashboard widget showing 5 most recent threads
 */

import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useThreads } from "@/hooks/use-threads";

export function RecentThreads() {
	const { threads } = useThreads();

	// Sort by updatedAt descending and take first 5
	const recentThreads = [...threads]
		.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
		.slice(0, 5);

	return (
		<Card>
			<CardHeader>
				<CardTitle>Recent Threads</CardTitle>
			</CardHeader>
			<CardContent>
				{recentThreads.length === 0 ? (
					<div className="flex flex-col items-center justify-center py-8 text-center">
						<MessageSquare className="h-12 w-12 text-muted-foreground mb-3 opacity-50" />
						<p className="text-sm text-muted-foreground mb-4">
							No conversations yet
						</p>
						<Link
							to="/chat"
							search={{ filter: "all" }}
							className="text-sm font-medium text-primary hover:underline"
						>
							Start a new chat
						</Link>
					</div>
				) : (
					<div className="space-y-0">
						{recentThreads.map((thread) => (
							<Link
								key={thread.id}
								to="/chat/$threadId"
								params={{ threadId: thread.id }}
								className="block group"
							>
								<div className="flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-md hover:bg-accent transition-colors">
									<div className="flex-1 min-w-0">
										<h4 className="text-sm font-medium truncate group-hover:text-accent-foreground">
											{thread.title || "Untitled Conversation"}
										</h4>
									</div>
									<div className="flex-shrink-0">
										<span className="text-xs text-muted-foreground">
											{formatDistanceToNow(thread.updatedAt, {
												addSuffix: true,
											})}
										</span>
									</div>
								</div>
								<div className="h-px bg-border/30 last:hidden" />
							</Link>
						))}
						<div className="pt-4">
							<Link
								to="/chat"
								search={{ filter: "all" }}
								className="text-sm text-muted-foreground hover:text-foreground transition-colors"
							>
								View all →
							</Link>
						</div>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
