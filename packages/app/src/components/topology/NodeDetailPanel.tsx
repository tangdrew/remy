/**
 * NodeDetailPanel - Shows details for selected topology node
 */

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { D3TopologyNode } from "./types";

interface NodeDetailPanelProps {
	node: D3TopologyNode | null;
	onClose: () => void;
}

export function NodeDetailPanel({ node, onClose }: NodeDetailPanelProps) {
	if (!node) return null;

	const statusColor =
		node.status === "online"
			? "bg-green-500"
			: node.status === "offline"
				? "bg-red-500"
				: "bg-yellow-500";

	const typeColor =
		node.type === "hub"
			? "bg-blue-500"
			: node.type === "worker"
				? "bg-green-500"
				: "bg-purple-500";

	return (
		<Card className="w-80 bg-gray-800/90 border-gray-700 text-gray-200 backdrop-blur-sm">
			<CardHeader>
				<div className="flex items-center justify-between">
					<CardTitle className="text-lg">{node.label}</CardTitle>
					<button
						type="button"
						onClick={onClose}
						className="text-gray-400 hover:text-gray-200 transition-colors"
					>
						✕
					</button>
				</div>
				<div className="flex gap-2 mt-2">
					<Badge className={typeColor}>{node.type}</Badge>
					<Badge className={statusColor}>{node.status}</Badge>
				</div>
			</CardHeader>
			<CardContent>
				<div className="space-y-3">
					<div>
						<div className="text-sm font-medium text-gray-400">Node ID</div>
						<div className="text-sm font-mono text-gray-300">{node.id}</div>
					</div>

					{node.metadata && (
						<>
							{node.metadata.platform && (
								<div>
									<div className="text-sm font-medium text-gray-400">
										Platform
									</div>
									<div className="text-sm text-gray-300">
										{node.metadata.platform}
									</div>
								</div>
							)}

							{node.metadata.capabilities &&
								Array.isArray(node.metadata.capabilities) && (
									<div>
										<div className="text-sm font-medium text-gray-400 mb-1">
											Capabilities
										</div>
										<div className="flex flex-wrap gap-1">
											{node.metadata.capabilities.map((cap) => (
												<Badge
													key={cap}
													variant="outline"
													className="text-xs border-gray-600 text-gray-300"
												>
													{cap}
												</Badge>
											))}
										</div>
									</div>
								)}

							{node.metadata.connectedAt && (
								<div>
									<div className="text-sm font-medium text-gray-400">
										Connected At
									</div>
									<div className="text-sm text-gray-300">
										{new Date(node.metadata.connectedAt).toLocaleString()}
									</div>
								</div>
							)}

							{/* Hub-specific stats */}
							{node.type === "hub" && (
								<>
									{typeof node.metadata.uptime === "number" && (
										<div>
											<div className="text-sm font-medium text-gray-400">
												Uptime
											</div>
											<div className="text-sm text-gray-300">
												{formatUptime(node.metadata.uptime as number)}
											</div>
										</div>
									)}

									{typeof node.metadata.totalMessages === "number" && (
										<div>
											<div className="text-sm font-medium text-gray-400">
												Total Messages
											</div>
											<div className="text-sm text-gray-300">
												{node.metadata.totalMessages}
											</div>
										</div>
									)}

									{typeof node.metadata.activeThreads === "number" && (
										<div>
											<div className="text-sm font-medium text-gray-400">
												Active Threads
											</div>
											<div className="text-sm text-gray-300">
												{node.metadata.activeThreads}
											</div>
										</div>
									)}

									{typeof node.metadata.memoryUsage === "number" && (
										<div>
											<div className="text-sm font-medium text-gray-400">
												Memory Usage
											</div>
											<div className="text-sm text-gray-300">
												{formatBytes(node.metadata.memoryUsage as number)}
											</div>
										</div>
									)}
								</>
							)}
						</>
					)}
				</div>
			</CardContent>
		</Card>
	);
}

/**
 * Format uptime in milliseconds to human-readable string
 */
function formatUptime(ms: number): string {
	const seconds = Math.floor(ms / 1000);
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);

	if (days > 0) {
		return `${days}d ${hours % 24}h ${minutes % 60}m`;
	}
	if (hours > 0) {
		return `${hours}h ${minutes % 60}m`;
	}
	if (minutes > 0) {
		return `${minutes}m ${seconds % 60}s`;
	}
	return `${seconds}s`;
}

/**
 * Format bytes to human-readable string
 */
function formatBytes(bytes: number): string {
	const units = ["B", "KB", "MB", "GB"];
	let value = bytes;
	let unitIndex = 0;

	while (value >= 1024 && unitIndex < units.length - 1) {
		value /= 1024;
		unitIndex++;
	}

	return `${value.toFixed(2)} ${units[unitIndex]}`;
}
