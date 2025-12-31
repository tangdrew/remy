/**
 * Settings route - Global application settings
 * Uses client-only rendering because TanStack DB hooks don't support SSR
 */

import type { ToolConfig } from "@remy/core";
import { createFileRoute } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ToolConfigPanel } from "../components/ToolConfigPanel";
import { Button } from "../components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../components/ui/card";
import {
	getToolDefaults,
	listTools,
	type ToolWithAccessLevel,
	updateToolDefaults,
} from "../lib/hub-client";

export const Route = createFileRoute("/settings")({
	component: SettingsRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function SettingsRoute() {
	const [isLoading, setIsLoading] = useState(true);
	const [isSaving, setIsSaving] = useState(false);
	const [tools, setTools] = useState<ToolWithAccessLevel[]>([]);
	const [config, setConfig] = useState<ToolConfig>({});
	const [hasChanges, setHasChanges] = useState(false);

	// Load initial data
	useEffect(() => {
		let mounted = true;

		async function loadData() {
			try {
				setIsLoading(true);

				// Load tools and current defaults in parallel
				const [toolsResult, defaultsResult] = await Promise.all([
					listTools(),
					getToolDefaults(),
				]);

				if (!mounted) return;

				setTools(toolsResult);
				setConfig(defaultsResult);
			} catch (error) {
				if (!mounted) return;
				console.error("Failed to load settings:", error);
				toast.error("Failed to load settings. Please try again.");
			} finally {
				if (mounted) {
					setIsLoading(false);
				}
			}
		}

		loadData();

		return () => {
			mounted = false;
		};
	}, []);

	// Handle config changes
	const handleConfigChange = (newConfig: ToolConfig) => {
		setConfig(newConfig);
		setHasChanges(true);
	};

	// Save changes
	const handleSave = async () => {
		try {
			setIsSaving(true);
			await updateToolDefaults(config);

			toast.success("Tool defaults saved successfully.");

			setHasChanges(false);
		} catch (error) {
			console.error("Failed to save settings:", error);
			toast.error("Failed to save settings. Please try again.");
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<div className="flex-1 overflow-auto">
			<div className="max-w-5xl mx-auto p-8 space-y-6">
				{/* Page Header */}
				<div className="space-y-2">
					<div className="flex items-center gap-2">
						<Settings className="w-6 h-6 text-muted-foreground" />
						<h1 className="text-3xl font-bold tracking-tight">Settings</h1>
					</div>
					<p className="text-muted-foreground">
						Configure global application settings
					</p>
				</div>

				{/* Tool Configuration Section */}
				<Card>
					<CardHeader>
						<CardTitle>Default Tool Configuration</CardTitle>
						<CardDescription>
							Configure default tool access levels for new threads. These
							settings will be applied when creating new conversations.
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						<ToolConfigPanel
							tools={tools}
							config={config}
							onChange={handleConfigChange}
							isLoading={isLoading}
						/>

						{/* Save Button */}
						<div className="flex justify-end pt-4 border-t">
							<Button
								onClick={handleSave}
								disabled={!hasChanges || isSaving}
								size="default"
							>
								{isSaving ? "Saving..." : "Save Changes"}
							</Button>
						</div>
					</CardContent>
				</Card>
			</div>
		</div>
	);
}
