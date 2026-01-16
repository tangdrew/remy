/**
 * Settings route - Application settings with tool configuration
 *
 * Following TanStack Start patterns:
 * - ssr: false since Zero doesn't support SSR
 * - Uses Zero sync for settings data
 */

import { createFileRoute } from "@tanstack/react-router";
import { Moon, Sun } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { ToolWithAccessLevel } from "@/components/settings/ToolConfigPanel";
import { ToolConfigPanel } from "@/components/settings/ToolConfigPanel";
import { useTheme } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useSettings } from "@/hooks/use-settings";
import { queries, useQuery } from "@/store/zero";
import type { ToolConfig } from "@/types/tool";

export const Route = createFileRoute("/settings/")({
	component: SettingsPage,
	// Zero doesn't support SSR
	ssr: false,
});

function SettingsPage() {
	const { theme, setTheme } = useTheme();
	const themeId = useId();
	const { toolDefaults, updateToolDefaults } = useSettings();

	// Local state for tool config changes
	const [localConfig, setLocalConfig] = useState<ToolConfig>(
		toolDefaults || {},
	);
	const [hasChanges, setHasChanges] = useState(false);
	const [isSaving, setIsSaving] = useState(false);

	// Query online workers from Zero
	const [workers] = useQuery(queries.workers.online());

	// Aggregate tools from all online workers
	const tools = useMemo<ToolWithAccessLevel[]>(() => {
		const toolMap = new Map<string, ToolWithAccessLevel>();

		for (const worker of workers) {
			// Worker tools are stored as JSON array in the database
			const workerTools =
				(worker.tools as Array<{
					name: string;
					description?: string;
					annotations?: {
						destructiveHint?: boolean;
						readOnlyHint?: boolean;
					};
				}>) || [];

			for (const tool of workerTools) {
				// Deduplicate - only add if not already present
				if (!toolMap.has(tool.name)) {
					toolMap.set(tool.name, {
						name: tool.name,
						description: tool.description || "",
						// Use existing config or default to "approval"
						accessLevel: toolDefaults?.[tool.name] || "approval",
						annotations: tool.annotations || {},
					});
				}
			}
		}

		return Array.from(toolMap.values());
	}, [workers, toolDefaults]);

	const handleConfigChange = (newConfig: ToolConfig) => {
		setLocalConfig(newConfig);
		setHasChanges(true);
	};

	const handleSave = async () => {
		try {
			setIsSaving(true);
			updateToolDefaults(localConfig);
			setHasChanges(false);
		} catch (error) {
			console.error("Failed to save settings:", error);
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<div className="container mx-auto p-6">
			<div className="mb-6">
				<h1 className="text-3xl font-bold">Settings</h1>
				<p className="text-muted-foreground mt-2">
					Manage your application preferences
				</p>
			</div>

			<div className="grid gap-6 max-w-2xl">
				{/* Appearance Settings */}
				<Card>
					<CardHeader>
						<CardTitle>Appearance</CardTitle>
						<CardDescription>
							Customize how Remy looks on your device
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						<div className="flex items-center justify-between">
							<div className="space-y-0.5">
								<Label htmlFor={themeId}>Theme</Label>
								<p className="text-muted-foreground text-sm">
									Select your preferred color scheme
								</p>
							</div>
							<Select value={theme} onValueChange={setTheme}>
								<SelectTrigger id={themeId} className="w-[180px]">
									<SelectValue placeholder="Select theme" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="light">
										<div className="flex items-center gap-2">
											<Sun className="h-4 w-4" />
											<span>Light</span>
										</div>
									</SelectItem>
									<SelectItem value="dark">
										<div className="flex items-center gap-2">
											<Moon className="h-4 w-4" />
											<span>Dark</span>
										</div>
									</SelectItem>
									<SelectItem value="system">
										<div className="flex items-center gap-2">
											<span>System</span>
										</div>
									</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</CardContent>
				</Card>

				{/* Tool Configuration */}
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
							config={localConfig}
							onChange={handleConfigChange}
							isLoading={false}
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

				{/* Keyboard Shortcuts */}
				<Card>
					<CardHeader>
						<CardTitle>Keyboard Shortcuts</CardTitle>
						<CardDescription>
							Quick actions to navigate and control Remy
						</CardDescription>
					</CardHeader>
					<CardContent>
						<div className="space-y-3">
							<div className="flex items-center justify-between">
								<span className="text-sm">Command Palette</span>
								<kbd className="bg-muted text-muted-foreground px-2 py-1 text-xs rounded border">
									⌘K
								</kbd>
							</div>
						</div>
					</CardContent>
				</Card>

				{/* About */}
				<Card>
					<CardHeader>
						<CardTitle>About</CardTitle>
						<CardDescription>Information about Remy</CardDescription>
					</CardHeader>
					<CardContent>
						<div className="space-y-2 text-sm">
							<div className="flex justify-between">
								<span className="text-muted-foreground">Version</span>
								<span className="font-mono">0.1.0</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Built with</span>
								<span>React + TanStack</span>
							</div>
						</div>
					</CardContent>
				</Card>
			</div>
		</div>
	);
}
