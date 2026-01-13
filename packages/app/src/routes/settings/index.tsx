/**
 * Settings route - Basic settings with theme toggle
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 */

import { createFileRoute } from "@tanstack/react-router";
import { Moon, Sun } from "lucide-react";
import { useId } from "react";
import { useTheme } from "@/components/ThemeProvider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/settings/")({
	component: SettingsPage,
	// Zero doesn't support SSR
	ssr: false,
});

function SettingsPage() {
	const { theme, setTheme } = useTheme();
	const themeId = useId();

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
						<CardDescription>
							Information about Remy
						</CardDescription>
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
