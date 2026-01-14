/**
 * WorkerCard - displays worker status, name, capabilities, and tools
 */

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Worker } from "@/types/worker";
import { ToolCard } from "./ToolCard";
import { WorkerStatusBadge } from "./WorkerStatusBadge";

interface WorkerCardProps {
	worker: Worker;
	onEditName: (worker: Worker) => void;
}

export function WorkerCard({ worker, onEditName }: WorkerCardProps) {
	const [expanded, setExpanded] = useState(false);

	// Display name or ID
	const displayName = worker.name || worker.id;

	// Time since last heartbeat
	const getHeartbeatStatus = () => {
		if (!worker.lastHeartbeat) return "Never";

		const now = new Date();
		const lastBeat = new Date(worker.lastHeartbeat);
		const diffMs = now.getTime() - lastBeat.getTime();
		const diffSec = Math.floor(diffMs / 1000);
		const diffMin = Math.floor(diffSec / 60);
		const diffHour = Math.floor(diffMin / 60);
		const diffDay = Math.floor(diffHour / 24);

		if (diffSec < 60) return `${diffSec}s ago`;
		if (diffMin < 60) return `${diffMin}m ago`;
		if (diffHour < 24) return `${diffHour}h ago`;
		return `${diffDay}d ago`;
	};

	const tools = worker.tools || [];
	const capabilities = worker.capabilities || [];

	return (
		<Card className="bg-card/50 hover:bg-card/70 transition-colors">
			<CardHeader>
				<CardTitle className="text-base flex items-center justify-between">
					<span className="truncate">{displayName}</span>
					<WorkerStatusBadge status={worker.status} />
				</CardTitle>
			</CardHeader>

			<CardContent className="space-y-3">
				{/* Quick info */}
				<div className="grid grid-cols-2 gap-2 text-sm">
					<div>
						<span className="text-muted-foreground">Capabilities:</span>{" "}
						<span className="font-medium">{capabilities.length}</span>
					</div>
					<div>
						<span className="text-muted-foreground">Tools:</span>{" "}
						<span className="font-medium">{tools.length}</span>
					</div>
					<div className="col-span-2">
						<span className="text-muted-foreground">Last seen:</span>{" "}
						<span className="font-medium">{getHeartbeatStatus()}</span>
					</div>
				</div>

				{/* Actions */}
				<div className="flex items-center gap-2 pt-2">
					<button
						type="button"
						onClick={() => setExpanded(!expanded)}
						className="text-xs text-primary hover:underline"
					>
						{expanded ? "Hide details" : "Show details"}
					</button>
					<span className="text-muted-foreground">•</span>
					<button
						type="button"
						onClick={() => onEditName(worker)}
						className="text-xs text-primary hover:underline"
					>
						Edit name
					</button>
				</div>

				{/* Expanded details */}
				{expanded && (
					<div className="pt-3 border-t border-border/40 space-y-4">
						{/* Platform info */}
						{worker.platform && (
							<div>
								<h4 className="text-xs font-semibold mb-2 text-muted-foreground">
									Platform
								</h4>
								<div className="text-xs space-y-1">
									{worker.platform.os && (
										<div>
											<span className="text-muted-foreground">OS:</span>{" "}
											{worker.platform.os}
										</div>
									)}
									{worker.platform.arch && (
										<div>
											<span className="text-muted-foreground">Arch:</span>{" "}
											{worker.platform.arch}
										</div>
									)}
									{worker.platform.hostname && (
										<div>
											<span className="text-muted-foreground">Host:</span>{" "}
											{worker.platform.hostname}
										</div>
									)}
								</div>
							</div>
						)}

						{/* Capabilities */}
						{capabilities.length > 0 && (
							<div>
								<h4 className="text-xs font-semibold mb-2 text-muted-foreground">
									Capabilities
								</h4>
								<div className="flex flex-wrap gap-1">
									{capabilities.map((cap) => (
										<span
											key={cap}
											className="text-xs px-2 py-0.5 bg-primary/10 text-primary rounded"
										>
											{cap}
										</span>
									))}
								</div>
							</div>
						)}

						{/* Tools */}
						{tools.length > 0 && (
							<div>
								<h4 className="text-xs font-semibold mb-2 text-muted-foreground">
									Tools ({tools.length})
								</h4>
								<div className="grid gap-2">
									{tools.map((tool) => (
										<ToolCard key={tool.name} tool={tool} />
									))}
								</div>
							</div>
						)}
					</div>
				)}
			</CardContent>
		</Card>
	);
}
