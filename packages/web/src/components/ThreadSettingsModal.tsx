/**
 * ThreadSettingsModal component
 * Modal dialog for configuring tool access levels for a specific thread
 */

import type { ToolConfig } from "@remy/core";
import { Settings } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ToolConfigPanel } from "./ToolConfigPanel";
import {
	listTools,
	updateThreadToolConfig,
	type ToolWithAccessLevel,
} from "@/lib/hub-client";

interface ThreadSettingsModalProps {
	threadId: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function ThreadSettingsModal({
	threadId,
	open,
	onOpenChange,
}: ThreadSettingsModalProps) {
	const [tools, setTools] = useState<ToolWithAccessLevel[]>([]);
	const [config, setConfig] = useState<ToolConfig>({});
	const [isLoading, setIsLoading] = useState(false);
	const [isSaving, setIsSaving] = useState(false);

	// Load tools when modal opens
	const loadTools = useCallback(async () => {
		if (!open) return;

		setIsLoading(true);
		try {
			const fetchedTools = await listTools(threadId);
			setTools(fetchedTools);

			// Build initial config from tool access levels
			const initialConfig: ToolConfig = {};
			for (const tool of fetchedTools) {
				initialConfig[tool.name] = tool.accessLevel;
			}
			setConfig(initialConfig);
		} catch (error) {
			console.error("Failed to load tools:", error);
		} finally {
			setIsLoading(false);
		}
	}, [threadId, open]);

	useEffect(() => {
		loadTools();
	}, [loadTools]);

	const handleSave = async () => {
		setIsSaving(true);
		try {
			await updateThreadToolConfig(threadId, config);
			console.log("Tool configuration saved successfully");
			onOpenChange(false);
		} catch (error) {
			console.error("Failed to save tool configuration:", error);
			// TODO: Show error toast
		} finally {
			setIsSaving(false);
		}
	};

	const handleReset = () => {
		// Reset to default (empty config means use global defaults)
		setConfig({});
		console.log("Tool configuration reset to defaults");
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<Settings className="h-5 w-5" />
						Thread Tool Settings
					</DialogTitle>
					<DialogDescription>
						Configure which tools can be used in this thread and whether they
						require approval.
					</DialogDescription>
				</DialogHeader>

				<div className="flex-1 overflow-y-auto py-4">
					<ToolConfigPanel
						tools={tools}
						config={config}
						onChange={setConfig}
						isLoading={isLoading}
					/>
				</div>

				<DialogFooter className="flex-row justify-between sm:justify-between">
					<Button
						type="button"
						variant="outline"
						onClick={handleReset}
						disabled={isSaving || isLoading}
					>
						Reset to Defaults
					</Button>
					<div className="flex gap-2">
						<Button
							type="button"
							variant="ghost"
							onClick={() => onOpenChange(false)}
							disabled={isSaving}
						>
							Cancel
						</Button>
						<Button
							type="button"
							onClick={handleSave}
							disabled={isSaving || isLoading}
						>
							{isSaving ? "Saving..." : "Save"}
						</Button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
