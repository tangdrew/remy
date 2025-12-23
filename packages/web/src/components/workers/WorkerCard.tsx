import {
	Activity,
	AlertCircle,
	CheckCircle,
	RefreshCw,
	Server,
	XCircle,
} from "lucide-react";
import type { Worker } from "@/hooks/useWorkers";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useState } from "react";

interface WorkerCardProps {
	worker: Worker;
	onReconnect?: (workerId: string) => void;
}

export function WorkerCard({ worker, onReconnect }: WorkerCardProps) {
	const [isReconnecting, setIsReconnecting] = useState(false);

	// Determine worker health based on status and last heartbeat
	const getHealthStatus = () => {
		if (worker.status === "online") {
			if (!worker.lastHeartbeat) return "healthy";

			const now = new Date();
			const timeSinceHeartbeat =
				now.getTime() - worker.lastHeartbeat.getTime();
			const minutesSinceHeartbeat = timeSinceHeartbeat / 1000 / 60;

			if (minutesSinceHeartbeat < 1) return "healthy";
			if (minutesSinceHeartbeat < 5) return "warning";
			return "unhealthy";
		}
		if (worker.status === "busy") return "busy";
		return "offline";
	};

	const healthStatus = getHealthStatus();
	const toolNames = worker.tools ? Object.keys(worker.tools) : [];

	// Health indicator configuration
	const healthConfig = {
		healthy: {
			icon: CheckCircle,
			color: "text-green-500",
			bgColor: "bg-green-500/10",
			label: "Healthy",
			variant: "default" as const,
		},
		warning: {
			icon: AlertCircle,
			color: "text-yellow-500",
			bgColor: "bg-yellow-500/10",
			label: "Slow Response",
			variant: "outline" as const,
		},
		unhealthy: {
			icon: AlertCircle,
			color: "text-orange-500",
			bgColor: "bg-orange-500/10",
			label: "Unhealthy",
			variant: "outline" as const,
		},
		busy: {
			icon: Activity,
			color: "text-blue-500",
			bgColor: "bg-blue-500/10",
			label: "Busy",
			variant: "secondary" as const,
		},
		offline: {
			icon: XCircle,
			color: "text-red-500",
			bgColor: "bg-red-500/10",
			label: "Offline",
			variant: "outline" as const,
		},
	};

	const config = healthConfig[healthStatus];
	const HealthIcon = config.icon;

	const handleReconnect = async () => {
		if (!onReconnect) return;

		setIsReconnecting(true);
		try {
			await onReconnect(worker.id);
		} finally {
			// Reset after 2 seconds regardless of outcome
			setTimeout(() => setIsReconnecting(false), 2000);
		}
	};

	const formatLastSeen = (date: Date | null) => {
		if (!date) return "Never";

		const now = new Date();
		const diffMs = now.getTime() - date.getTime();
		const diffSecs = Math.floor(diffMs / 1000);
		const diffMins = Math.floor(diffSecs / 60);
		const diffHours = Math.floor(diffMins / 60);

		if (diffSecs < 60) return "Just now";
		if (diffMins < 60) return `${diffMins}m ago`;
		if (diffHours < 24) return `${diffHours}h ago`;
		return date.toLocaleDateString();
	};

	return (
		<Card className="overflow-hidden">
			<CardHeader>
				<div className="flex items-start gap-2">
					<div className={`p-2 rounded-lg ${config.bgColor}`}>
						<Server className="w-5 h-5" />
					</div>
					<div className="flex-1 min-w-0">
						<CardTitle className="text-base truncate">
							{worker.name || worker.id}
						</CardTitle>
						<CardDescription className="text-xs mt-1">
							{worker.id !== worker.name && worker.name && (
								<span className="block truncate">{worker.id}</span>
							)}
						</CardDescription>
					</div>
					<div className={`p-1 rounded-full ${config.bgColor}`}>
						<HealthIcon className={`w-4 h-4 ${config.color}`} />
					</div>
				</div>
			</CardHeader>

			<CardContent className="space-y-3">
				{/* Status Badge */}
				<div className="flex items-center gap-2">
					<Badge variant={config.variant}>{config.label}</Badge>
					<span className="text-xs text-muted-foreground">
						{formatLastSeen(worker.lastHeartbeat)}
					</span>
				</div>

				{/* Tool Capabilities */}
				{toolNames.length > 0 && (
					<div>
						<p className="text-xs font-medium text-muted-foreground mb-2">
							Capabilities ({toolNames.length})
						</p>
						<div className="flex flex-wrap gap-1">
							{toolNames.slice(0, 6).map((tool) => (
								<Badge key={tool} variant="outline" className="text-xs">
									{tool}
								</Badge>
							))}
							{toolNames.length > 6 && (
								<Badge variant="outline" className="text-xs">
									+{toolNames.length - 6} more
								</Badge>
							)}
						</div>
					</div>
				)}

				{/* No tools message */}
				{toolNames.length === 0 && (
					<p className="text-xs text-muted-foreground italic">
						No capabilities registered
					</p>
				)}
			</CardContent>

			{/* Reconnect Action */}
			{(healthStatus === "offline" || healthStatus === "unhealthy") &&
				onReconnect && (
					<CardFooter>
						<Button
							variant="outline"
							size="sm"
							onClick={handleReconnect}
							disabled={isReconnecting}
							className="w-full"
						>
							<RefreshCw
								className={`w-4 h-4 ${isReconnecting ? "animate-spin" : ""}`}
							/>
							{isReconnecting ? "Reconnecting..." : "Reconnect"}
						</Button>
					</CardFooter>
				)}
		</Card>
	);
}
