import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Settings state interface
 */
interface SettingsState {
	// Appearance
	theme: "light" | "dark" | "system";
	// Connection
	hubUrl: string;
	clientId: string;
	// Display
	compactMode: boolean;
	showTimestamps: boolean;
}

/**
 * Default settings
 */
const defaultSettings: SettingsState = {
	theme: "system",
	hubUrl: "http://localhost:3000",
	clientId: "web-client",
	compactMode: false,
	showTimestamps: true,
};

/**
 * Load settings from localStorage
 */
function loadSettings(): SettingsState {
	try {
		const stored = localStorage.getItem("remy-settings");
		if (stored) {
			return { ...defaultSettings, ...JSON.parse(stored) };
		}
	} catch (error) {
		console.error("Failed to load settings:", error);
	}
	return defaultSettings;
}

/**
 * Save settings to localStorage
 */
function saveSettings(settings: SettingsState): void {
	try {
		localStorage.setItem("remy-settings", JSON.stringify(settings));
	} catch (error) {
		console.error("Failed to save settings:", error);
	}
}

/**
 * Apply theme to document
 */
function applyTheme(theme: "light" | "dark" | "system"): void {
	if (theme === "system") {
		// Check system preference
		const prefersDark = window.matchMedia(
			"(prefers-color-scheme: dark)",
		).matches;
		document.documentElement.classList.toggle("dark", prefersDark);
	} else {
		document.documentElement.classList.toggle("dark", theme === "dark");
	}
}

/**
 * Settings Dialog Props
 */
interface SettingsProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

/**
 * Settings Dialog Component
 *
 * Provides configuration for:
 * - Appearance: Theme selection (dark/light/system)
 * - Connection: Hub URL and client ID
 * - Display: Compact mode, timestamps
 *
 * Settings are persisted to localStorage and applied on change.
 *
 * @example
 * ```tsx
 * const [open, setOpen] = useState(false);
 * <Settings open={open} onOpenChange={setOpen} />
 * ```
 */
export function Settings({ open, onOpenChange }: SettingsProps) {
	const [settings, setSettings] = useState<SettingsState>(defaultSettings);
	const [hasChanges, setHasChanges] = useState(false);
	const hubUrlId = useId();
	const clientIdId = useId();

	// Load settings on mount
	useEffect(() => {
		const loaded = loadSettings();
		setSettings(loaded);
		applyTheme(loaded.theme);
	}, []);

	// Update a setting
	const updateSetting = <K extends keyof SettingsState>(
		key: K,
		value: SettingsState[K],
	) => {
		setSettings((prev) => {
			const updated = { ...prev, [key]: value };
			return updated;
		});
		setHasChanges(true);
	};

	// Save settings
	const handleSave = () => {
		saveSettings(settings);
		applyTheme(settings.theme);
		setHasChanges(false);
		onOpenChange(false);
	};

	// Reset to defaults
	const handleReset = () => {
		setSettings(loadSettings());
		setHasChanges(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>Settings</DialogTitle>
					<DialogDescription>
						Configure appearance, connection, and display preferences
					</DialogDescription>
				</DialogHeader>

				<Tabs defaultValue="appearance" className="w-full">
					<TabsList className="w-full">
						<TabsTrigger value="appearance" className="flex-1">
							Appearance
						</TabsTrigger>
						<TabsTrigger value="connection" className="flex-1">
							Connection
						</TabsTrigger>
						<TabsTrigger value="display" className="flex-1">
							Display
						</TabsTrigger>
					</TabsList>

					{/* Appearance Tab */}
					<TabsContent value="appearance" className="space-y-4 mt-4">
						<div className="space-y-2">
							<div className="text-sm font-medium">Theme</div>
							<p className="text-sm text-muted-foreground">
								Choose your preferred color scheme
							</p>
							<div className="grid grid-cols-3 gap-3 mt-3">
								{/* Light Theme */}
								<button
									type="button"
									onClick={() => updateSetting("theme", "light")}
									className={`flex flex-col items-center gap-2 p-4 border-2 rounded-lg transition-colors ${
										settings.theme === "light"
											? "border-primary bg-primary/5"
											: "border-border hover:border-primary/50"
									}`}
								>
									<Sun className="h-6 w-6" />
									<span className="text-sm font-medium">Light</span>
								</button>

								{/* Dark Theme */}
								<button
									type="button"
									onClick={() => updateSetting("theme", "dark")}
									className={`flex flex-col items-center gap-2 p-4 border-2 rounded-lg transition-colors ${
										settings.theme === "dark"
											? "border-primary bg-primary/5"
											: "border-border hover:border-primary/50"
									}`}
								>
									<Moon className="h-6 w-6" />
									<span className="text-sm font-medium">Dark</span>
								</button>

								{/* System Theme */}
								<button
									type="button"
									onClick={() => updateSetting("theme", "system")}
									className={`flex flex-col items-center gap-2 p-4 border-2 rounded-lg transition-colors ${
										settings.theme === "system"
											? "border-primary bg-primary/5"
											: "border-border hover:border-primary/50"
									}`}
								>
									<Monitor className="h-6 w-6" />
									<span className="text-sm font-medium">System</span>
								</button>
							</div>
						</div>
					</TabsContent>

					{/* Connection Tab */}
					<TabsContent value="connection" className="space-y-4 mt-4">
						<div className="space-y-2">
							<label htmlFor={hubUrlId} className="text-sm font-medium">
								Hub URL
							</label>
							<p className="text-sm text-muted-foreground">
								The URL of your Remy Hub instance
							</p>
							<Input
								id={hubUrlId}
								type="url"
								value={settings.hubUrl}
								onChange={(e) => updateSetting("hubUrl", e.target.value)}
								placeholder="http://localhost:3000"
								className="mt-1"
							/>
						</div>

						<div className="space-y-2">
							<label htmlFor={clientIdId} className="text-sm font-medium">
								Client ID
							</label>
							<p className="text-sm text-muted-foreground">
								Unique identifier for this client
							</p>
							<Input
								id={clientIdId}
								type="text"
								value={settings.clientId}
								onChange={(e) => updateSetting("clientId", e.target.value)}
								placeholder="web-client"
								className="mt-1"
							/>
						</div>

						<div className="mt-4 p-3 border rounded-lg bg-muted/50">
							<p className="text-xs text-muted-foreground">
								<strong>Note:</strong> Connection changes will take effect after
								refreshing the page.
							</p>
						</div>
					</TabsContent>

					{/* Display Tab */}
					<TabsContent value="display" className="space-y-4 mt-4">
						<div className="space-y-4">
							{/* Compact Mode */}
							<div className="flex items-start justify-between p-4 border rounded-lg">
								<div className="flex-1">
									<div className="text-sm font-medium">Compact Mode</div>
									<p className="text-sm text-muted-foreground mt-1">
										Reduce spacing and padding for a denser interface
									</p>
								</div>
								<button
									type="button"
									onClick={() =>
										updateSetting("compactMode", !settings.compactMode)
									}
									className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
										settings.compactMode
											? "bg-primary"
											: "bg-muted-foreground/30"
									}`}
									role="switch"
									aria-checked={settings.compactMode}
								>
									<span
										className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
											settings.compactMode ? "translate-x-6" : "translate-x-1"
										}`}
									/>
								</button>
							</div>

							{/* Show Timestamps */}
							<div className="flex items-start justify-between p-4 border rounded-lg">
								<div className="flex-1">
									<div className="text-sm font-medium">Show Timestamps</div>
									<p className="text-sm text-muted-foreground mt-1">
										Display timestamps on messages and events
									</p>
								</div>
								<button
									type="button"
									onClick={() =>
										updateSetting("showTimestamps", !settings.showTimestamps)
									}
									className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
										settings.showTimestamps
											? "bg-primary"
											: "bg-muted-foreground/30"
									}`}
									role="switch"
									aria-checked={settings.showTimestamps}
								>
									<span
										className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
											settings.showTimestamps
												? "translate-x-6"
												: "translate-x-1"
										}`}
									/>
								</button>
							</div>
						</div>
					</TabsContent>
				</Tabs>

				{/* Footer Actions */}
				<div className="flex justify-between items-center pt-4 border-t">
					<Button
						variant="outline"
						onClick={handleReset}
						disabled={!hasChanges}
					>
						Reset
					</Button>
					<div className="flex gap-2">
						<Button variant="ghost" onClick={() => onOpenChange(false)}>
							Cancel
						</Button>
						<Button onClick={handleSave} disabled={!hasChanges}>
							Save Changes
						</Button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}

/**
 * Hook to access settings from localStorage
 *
 * @example
 * ```tsx
 * const settings = useSettings();
 * const theme = settings.theme;
 * ```
 */
export function useSettings(): SettingsState {
	const [settings, setSettings] = useState<SettingsState>(defaultSettings);

	useEffect(() => {
		setSettings(loadSettings());

		// Listen for storage events (settings changed in another tab)
		const handleStorageChange = (e: StorageEvent) => {
			if (e.key === "remy-settings" && e.newValue) {
				try {
					setSettings(JSON.parse(e.newValue));
				} catch (error) {
					console.error("Failed to parse settings from storage event:", error);
				}
			}
		};

		window.addEventListener("storage", handleStorageChange);
		return () => window.removeEventListener("storage", handleStorageChange);
	}, []);

	return settings;
}
