import { Check, Shield, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ToolApprovalProps {
	toolName: string;
	input: unknown;
	onApprove: () => void;
	onDeny: () => void;
}

export function ToolApproval({
	toolName,
	input,
	onApprove,
	onDeny,
}: ToolApprovalProps) {
	return (
		<div className="border rounded-lg p-4 bg-amber-50 dark:bg-amber-950">
			<div className="flex items-center gap-2 mb-2">
				<Shield className="w-5 h-5 text-amber-600" />
				<span className="font-medium">Approval Required</span>
			</div>
			<p className="text-sm mb-2">
				Tool: <code className="bg-muted px-1 rounded">{toolName}</code>
			</p>
			<pre className="text-xs bg-muted p-2 rounded mb-3 overflow-auto max-h-48">
				{JSON.stringify(input, null, 2)}
			</pre>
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
