/**
 * Settings route - Application settings with tool configuration
 *
 * Following TanStack Start patterns:
 * - ssr: false since Zero doesn't support SSR
 * - Uses Zero sync for settings data
 */

import { createFileRoute } from "@tanstack/react-router";
import { Bell, Bot, Moon, Puzzle, Sun, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { ToolWithAccessLevel } from "@/components/settings/ToolConfigPanel";
import { ToolConfigPanel } from "@/components/settings/ToolConfigPanel";
import { useTheme } from "@/components/ThemeProvider";
import { Badge } from "@/components/ui/badge";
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
import { Switch } from "@/components/ui/switch";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import { useSettings } from "@/hooks/use-settings";
import { queries, useQuery, useZero } from "@/store/zero";
import type { ToolConfig } from "@/types/tool";

export const Route = createFileRoute("/settings/")({
	component: SettingsPage,
	// Zero doesn't support SSR
	ssr: false,
});

function SettingsPage() {
	const { theme, setTheme } = useTheme();
	const themeId = useId();
	const {
		toolDefaults,
		updateToolDefaults,
		llmConfig,
		updateLLMConfig,
		authStatus,
	} = useSettings();
	const zero = useZero();
	const push = usePushNotifications();

	// Query extensions from Zero
	const [extensionsList] = useQuery(queries.extensions.all());

	// LLM provider selection state
	const [providers, setProviders] = useState<string[]>([]);
	const [models, setModels] = useState<string[]>([]);
	const [selectedProvider, setSelectedProvider] = useState(
		llmConfig?.provider || "anthropic",
	);
	const [selectedModel, setSelectedModel] = useState(
		llmConfig?.model || "claude-sonnet-4-20250514",
	);
	const [llmHasChanges, setLlmHasChanges] = useState(false);

	// Load providers on mount
	useEffect(() => {
		fetch("/api/providers")
			.then((r) => r.json())
			.then((data) => setProviders(data.providers || []))
			.catch(console.error);
	}, []);

	// Sync auth status on mount
	useEffect(() => {
		fetch("/api/auth/sync", { method: "POST" }).catch(console.error);
	}, []);

	// Load models when provider changes
	useEffect(() => {
		if (selectedProvider) {
			fetch(`/api/providers?provider=${selectedProvider}`)
				.then((r) => r.json())
				.then((data) => setModels(data.models || []))
				.catch(console.error);
		}
	}, [selectedProvider]);

	// Sync with persisted settings
	useEffect(() => {
		if (llmConfig) {
			setSelectedProvider(llmConfig.provider);
			setSelectedModel(llmConfig.model);
		}
	}, [llmConfig]);

	const handleProviderChange = useCallback(
		(provider: string) => {
			setSelectedProvider(provider);
			setSelectedModel(""); // Reset model when provider changes
			setLlmHasChanges(true);
		},
		[],
	);

	const handleModelChange = useCallback(
		(model: string) => {
			setSelectedModel(model);
			setLlmHasChanges(true);
		},
		[],
	);

	const handleSaveLLM = useCallback(() => {
		if (selectedProvider && selectedModel) {
			updateLLMConfig({
				provider: selectedProvider,
				model: selectedModel,
			});
			setLlmHasChanges(false);
		}
	}, [selectedProvider, selectedModel, updateLLMConfig]);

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

				{/* Push Notifications */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Bell className="h-5 w-5" />
							Push Notifications
						</CardTitle>
						<CardDescription>
							Get notified when agent tasks complete, schedules run, or
							approval is needed
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						{push.permission === "unsupported" && (
							<p className="text-muted-foreground text-sm">
								Push notifications are not supported in this browser.
							</p>
						)}
						{push.permission === "unconfigured" && (
							<p className="text-muted-foreground text-sm">
								Push notifications are not configured on the server. Run{" "}
								<code className="bg-muted px-1 rounded text-xs">
									bun scripts/generate-vapid-keys.ts
								</code>{" "}
								and add the keys to your <code className="bg-muted px-1 rounded text-xs">.env</code> file.
							</p>
						)}
						{push.permission === "denied" && (
							<p className="text-destructive text-sm">
								Notification permission was denied. Please enable notifications
								for this site in your browser settings.
							</p>
						)}
						{push.permission !== "unsupported" &&
							push.permission !== "unconfigured" &&
							push.permission !== "denied" && (
								<>
									<div className="flex items-center justify-between">
										<div className="space-y-0.5">
											<Label>Enable on this device</Label>
											<p className="text-muted-foreground text-sm">
												{push.isSubscribed
													? "This device will receive push notifications"
													: "Subscribe to receive push notifications on this device"}
											</p>
										</div>
										<Switch
											checked={push.isSubscribed}
											disabled={push.isLoading}
											onCheckedChange={(checked) => {
												if (checked) {
													push.subscribe();
												} else {
													push.unsubscribe();
												}
											}}
										/>
									</div>
									{push.isSubscribed && (
										<div className="flex justify-end pt-4 border-t">
											<Button
												variant="outline"
												size="sm"
												onClick={push.sendTest}
											>
												Send Test Notification
											</Button>
										</div>
									)}
								</>
							)}
						{push.error && (
							<p className="text-destructive text-sm">{push.error}</p>
						)}
					</CardContent>
				</Card>

				{/* LLM Provider */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Bot className="h-5 w-5" />
							LLM Provider
							{authStatus && (
								<>
									{authStatus.type === "oauth" && (
										<Badge variant="default">Claude Max</Badge>
									)}
									{authStatus.type === "api_key" && (
										<Badge variant="secondary">API Key</Badge>
									)}
									{authStatus.type === "env" && (
										<Badge variant="secondary">Environment Variable</Badge>
									)}
									{authStatus.type === "none" && (
										<Badge variant="destructive">Not Configured</Badge>
									)}
								</>
							)}
						</CardTitle>
						<CardDescription>
							Choose which AI provider and model to use for agent conversations
							{authStatus?.type === "oauth" && authStatus.expires && (
								<span className="text-muted-foreground block text-xs mt-1">
									OAuth token expires{" "}
									{new Date(authStatus.expires).toLocaleDateString()}
								</span>
							)}
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						<div className="flex items-center justify-between">
							<div className="space-y-0.5">
								<Label>Provider</Label>
								<p className="text-muted-foreground text-sm">
									AI provider for agent conversations
								</p>
							</div>
							<Select
								value={selectedProvider}
								onValueChange={handleProviderChange}
							>
								<SelectTrigger className="w-[200px]">
									<SelectValue placeholder="Select provider" />
								</SelectTrigger>
								<SelectContent>
									{providers.map((p) => (
										<SelectItem key={p} value={p}>
											{p}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div className="flex items-center justify-between">
							<div className="space-y-0.5">
								<Label>Model</Label>
								<p className="text-muted-foreground text-sm">
									Model ID for the selected provider
								</p>
							</div>
							<Select
								value={selectedModel}
								onValueChange={handleModelChange}
							>
								<SelectTrigger className="w-[280px]">
									<SelectValue placeholder="Select model" />
								</SelectTrigger>
								<SelectContent>
									{models.map((m) => (
										<SelectItem key={m} value={m}>
											{m}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						{llmHasChanges && (
							<div className="flex justify-end pt-4 border-t">
								<Button onClick={handleSaveLLM} size="default">
									Save LLM Settings
								</Button>
							</div>
						)}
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

				{/* Extensions */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Puzzle className="h-5 w-5" />
							Extensions
						</CardTitle>
						<CardDescription>
							Manage extensions that add capabilities to the agent. Extensions
							can be created by the agent or added manually.
						</CardDescription>
					</CardHeader>
					<CardContent>
						{extensionsList.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								No extensions installed. The agent can create extensions using
								the create_extension tool.
							</p>
						) : (
							<div className="space-y-3">
								{extensionsList.map((ext) => (
									<div
										key={ext.id}
										className="flex items-center justify-between rounded-lg border p-3"
									>
										<div className="space-y-0.5">
											<div className="flex items-center gap-2">
												<span className="font-medium text-sm">
													{ext.name}
												</span>
												<span className="text-muted-foreground text-xs">
													v{ext.version}
												</span>
												<span className="text-muted-foreground text-xs rounded bg-muted px-1.5 py-0.5">
													{ext.created_by}
												</span>
											</div>
											{ext.description && (
												<p className="text-muted-foreground text-xs">
													{ext.description}
												</p>
											)}
										</div>
										<div className="flex items-center gap-2">
											<Switch
												checked={ext.enabled ?? false}
												onCheckedChange={(enabled) => {
													zero.mutate.extensions.toggleEnabled({
														id: ext.id,
														enabled,
														timestamp: Date.now(),
													});
												}}
											/>
											<Button
												variant="ghost"
												size="icon"
												className="h-8 w-8 text-muted-foreground hover:text-destructive"
												onClick={async () => {
													try {
														await fetch(
															`/api/extensions/${ext.id}`,
															{ method: "DELETE" },
														);
													} catch (err) {
														console.error(
															"Failed to delete extension:",
															err,
														);
													}
												}}
											>
												<Trash2 className="h-4 w-4" />
											</Button>
										</div>
									</div>
								))}
							</div>
						)}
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
