import {
	AlertTriangle,
	Check,
	ChevronDown,
	ChevronRight,
	Info,
	Shield,
	X,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ToolApprovalProps {
	toolName: string;
	input: unknown;
	onApprove: () => void;
	onDeny: () => void;
	description?: string;
	riskLevel?: "low" | "medium" | "high";
}

export function ToolApproval({
	toolName,
	input,
	onApprove,
	onDeny,
	description,
	riskLevel = "medium",
}: ToolApprovalProps) {
	const [isExpanded, setIsExpanded] = useState(false);

	const riskConfig = {
		low: {
			bg: "bg-green-50 dark:bg-green-950",
			text: "text-green-700 dark:text-green-300",
			badge:
				"bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300",
			icon: Info,
		},
		medium: {
			bg: "bg-amber-50 dark:bg-amber-950",
			text: "text-amber-700 dark:text-amber-300",
			badge:
				"bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300",
			icon: Shield,
		},
		high: {
			bg: "bg-red-50 dark:bg-red-950",
			text: "text-red-700 dark:text-red-300",
			badge: "bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300",
			icon: AlertTriangle,
		},
	};

	const config = riskConfig[riskLevel];
	const RiskIcon = config.icon;

	return (
		<div className={cn("border rounded-lg p-4", config.bg)}>
			{/* Header */}
			<div className="flex items-start justify-between gap-3 mb-3">
				<div className="flex items-center gap-2">
					<RiskIcon className={cn("w-5 h-5", config.text)} />
					<span className="font-medium">Approval Required</span>
				</div>
				<Badge className={config.badge} variant="outline">
					{riskLevel.toUpperCase()} RISK
				</Badge>
			</div>

			{/* Tool Info */}
			<div className="space-y-2 mb-3">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium">Tool:</span>
					<code className="bg-muted px-2 py-0.5 rounded text-sm font-mono">
						{toolName}
					</code>
				</div>

				{description && (
					<p className="text-sm text-muted-foreground">{description}</p>
				)}
			</div>

			{/* Collapsible Parameters */}
			<div className="mb-3">
				<button
					type="button"
					onClick={() => setIsExpanded(!isExpanded)}
					className="flex items-center gap-1 text-sm font-medium hover:underline mb-2"
				>
					{isExpanded ? (
						<ChevronDown className="w-4 h-4" />
					) : (
						<ChevronRight className="w-4 h-4" />
					)}
					Input Parameters{" "}
					{!isExpanded && `(${Object.keys((input as object) || {}).length})`}
				</button>

				{isExpanded && (
					<pre className="text-xs bg-muted p-3 rounded overflow-auto max-h-64 font-mono">
						{JSON.stringify(input, null, 2)}
					</pre>
				)}
			</div>

			{/* Action Buttons */}
			<div className="flex gap-2">
				<Button onClick={onApprove} size="sm">
					<Check className="w-4 h-4 mr-1" /> Approve
				</Button>
				<Button onClick={onDeny} variant="outline" size="sm">
					<X className="w-4 h-4 mr-1" /> Deny
				</Button>
			</div>
		</div>
	);
}
