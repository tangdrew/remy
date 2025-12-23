import { CheckCircle, Server, XCircle } from "lucide-react";
import type { Worker } from "~/hooks/useWorkers";

export function WorkerCard({ worker }: { worker: Worker }) {
	const isOnline = worker.status === "online";
	const toolNames = worker.tools ? Object.keys(worker.tools) : [];

	return (
		<div className="border rounded-lg p-4">
			<div className="flex items-center gap-2 mb-2">
				<Server className="w-5 h-5" />
				<span className="font-medium">{worker.name || worker.id}</span>
				{isOnline ? (
					<CheckCircle className="w-4 h-4 text-green-500 ml-auto" />
				) : (
					<XCircle className="w-4 h-4 text-red-500 ml-auto" />
				)}
			</div>
			<p className="text-sm text-muted-foreground">Status: {worker.status}</p>
			{worker.lastHeartbeat && (
				<p className="text-xs text-muted-foreground">
					Last seen: {worker.lastHeartbeat.toLocaleString()}
				</p>
			)}
			{toolNames.length > 0 && (
				<div className="mt-2">
					<p className="text-xs font-medium">Tools:</p>
					<div className="flex flex-wrap gap-1 mt-1">
						{toolNames.map((tool) => (
							<span key={tool} className="text-xs bg-muted px-2 py-0.5 rounded">
								{tool}
							</span>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
