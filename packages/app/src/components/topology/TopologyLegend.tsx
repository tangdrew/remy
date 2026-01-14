/**
 * TopologyLegend - Legend for topology visualization
 */

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function TopologyLegend() {
	return (
		<Card className="w-64 bg-gray-800/90 border-gray-700 text-gray-200 backdrop-blur-sm">
			<CardHeader>
				<CardTitle className="text-lg">Legend</CardTitle>
			</CardHeader>
			<CardContent className="space-y-4">
				{/* Node Types */}
				<div>
					<div className="text-sm font-medium text-gray-400 mb-2">
						Node Types
					</div>
					<div className="space-y-1">
						<div className="flex items-center gap-2">
							<div className="w-6 h-6 rounded-full bg-blue-500 border-2 border-white" />
							<span className="text-sm">Hub</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-4 h-4 rounded-full bg-green-500 border-2 border-white" />
							<span className="text-sm">Worker</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-4 h-4 rounded-full bg-purple-500 border-2 border-white" />
							<span className="text-sm">Client</span>
						</div>
					</div>
				</div>

				{/* Node Status */}
				<div>
					<div className="text-sm font-medium text-gray-400 mb-2">
						Node Status
					</div>
					<div className="space-y-1">
						<div className="flex items-center gap-2">
							<div className="w-3 h-3 rounded-full bg-green-500" />
							<span className="text-sm">Online</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-3 h-3 rounded-full bg-yellow-500" />
							<span className="text-sm">Connecting</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-3 h-3 rounded-full bg-red-500" />
							<span className="text-sm">Offline</span>
						</div>
					</div>
				</div>

				{/* Connection Latency */}
				<div>
					<div className="text-sm font-medium text-gray-400 mb-2">
						Connection Latency
					</div>
					<div className="space-y-1">
						<div className="flex items-center gap-2">
							<div className="w-8 h-1 bg-green-500" />
							<span className="text-sm">&lt; 100ms</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-8 h-1 bg-yellow-500" />
							<span className="text-sm">100-500ms</span>
						</div>
						<div className="flex items-center gap-2">
							<div className="w-8 h-1 bg-red-500" />
							<span className="text-sm">&gt; 500ms</span>
						</div>
					</div>
				</div>

				{/* Interactions */}
				<div>
					<div className="text-sm font-medium text-gray-400 mb-2">
						Interactions
					</div>
					<div className="space-y-1 text-sm text-gray-400">
						<div>• Click node for details</div>
						<div>• Drag nodes to reposition</div>
						<div>• Scroll to zoom</div>
						<div>• Drag background to pan</div>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
