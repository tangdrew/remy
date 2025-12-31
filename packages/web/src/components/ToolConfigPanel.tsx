/**
 * ToolConfigPanel component
 * Reusable component for configuring tool access levels (disabled/approval/auto)
 * Used in both thread settings and global settings
 */

import { useMemo, useState } from "react";
import type { ToolAccessLevel, ToolConfig } from "@remy/core";
import { Search } from "lucide-react";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Skeleton } from "./ui/skeleton";
import { cn } from "@/lib/utils";

export interface ToolWithAccessLevel {
	name: string;
	description: string;
	accessLevel: ToolAccessLevel;
	annotations?: {
		destructiveHint?: boolean;
		readOnlyHint?: boolean;
	};
}

export interface ToolConfigPanelProps {
	/** All available tools with current access level */
	tools: ToolWithAccessLevel[];
	/** Current config to show/edit */
	config: ToolConfig;
	/** Called when user changes a tool's level */
	onChange: (config: ToolConfig) => void;
	/** Loading state */
	isLoading?: boolean;
}

interface ToolsByNamespace {
	[namespace: string]: ToolWithAccessLevel[];
}

/**
 * Parse namespace from tool name (e.g., "fs_read" -> "fs")
 */
function getToolNamespace(toolName: string): string {
	const parts = toolName.split("_");
	return parts.length > 1 ? parts[0] : "other";
}

/**
 * SegmentedControl for tool access level selection
 */
function AccessLevelControl({
	value,
	onChange,
	disabled,
}: {
	value: ToolAccessLevel;
	onChange: (level: ToolAccessLevel) => void;
	disabled?: boolean;
}) {
	const options: { value: ToolAccessLevel; label: string }[] = [
		{ value: "disabled", label: "Disabled" },
		{ value: "approval", label: "Approval" },
		{ value: "auto", label: "Auto" },
	];

	return (
		<div className="inline-flex h-8 items-center justify-center rounded-lg bg-muted p-[3px]">
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					onClick={() => onChange(option.value)}
					disabled={disabled}
					className={cn(
						"inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-all",
						"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
						"disabled:pointer-events-none disabled:opacity-50",
						value === option.value
							? "bg-background text-foreground shadow-sm border border-input"
							: "text-muted-foreground hover:text-foreground",
					)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

/**
 * Single tool row with name, description, badges, and access control
 */
function ToolRow({
	tool,
	value,
	onChange,
}: {
	tool: ToolWithAccessLevel;
	value: ToolAccessLevel;
	onChange: (level: ToolAccessLevel) => void;
}) {
	return (
		<div className="flex items-start justify-between gap-4 py-3 border-b last:border-b-0">
			<div className="flex-1 min-w-0">
				<div className="flex items-center gap-2 mb-1">
					<span className="font-medium text-sm">{tool.name}</span>
					{tool.annotations?.destructiveHint && (
						<Badge variant="destructive" className="text-[10px] px-1.5 py-0">
							Destructive
						</Badge>
					)}
					{tool.annotations?.readOnlyHint && (
						<Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20">
							Read-only
						</Badge>
					)}
				</div>
				<p className="text-xs text-muted-foreground line-clamp-2">
					{tool.description}
				</p>
			</div>
			<div className="flex-shrink-0">
				<AccessLevelControl value={value} onChange={onChange} />
			</div>
		</div>
	);
}

/**
 * Loading skeleton for tool list
 */
function ToolListSkeleton() {
	return (
		<div className="space-y-4">
			{[1, 2, 3].map((i) => (
				<Card key={i}>
					<CardHeader>
						<Skeleton className="h-5 w-24" />
					</CardHeader>
					<CardContent className="space-y-3">
						{[1, 2, 3].map((j) => (
							<div key={j} className="flex items-center justify-between gap-4">
								<div className="flex-1 space-y-2">
									<Skeleton className="h-4 w-32" />
									<Skeleton className="h-3 w-full" />
								</div>
								<Skeleton className="h-8 w-48" />
							</div>
						))}
					</CardContent>
				</Card>
			))}
		</div>
	);
}

/**
 * Empty state when no tools match filter
 */
function EmptyState({ message }: { message: string }) {
	return (
		<div className="flex flex-col items-center justify-center py-12 text-center">
			<div className="rounded-full bg-muted p-3 mb-4">
				<Search className="h-6 w-6 text-muted-foreground" />
			</div>
			<p className="text-sm text-muted-foreground">{message}</p>
		</div>
	);
}

export function ToolConfigPanel({
	tools,
	config,
	onChange,
	isLoading = false,
}: ToolConfigPanelProps) {
	const [searchQuery, setSearchQuery] = useState("");

	// Group tools by namespace and filter by search
	const toolsByNamespace = useMemo<ToolsByNamespace>(() => {
		const filtered = tools.filter((tool) => {
			if (!searchQuery) return true;
			const query = searchQuery.toLowerCase();
			return (
				tool.name.toLowerCase().includes(query) ||
				tool.description.toLowerCase().includes(query)
			);
		});

		const grouped: ToolsByNamespace = {};
		for (const tool of filtered) {
			const namespace = getToolNamespace(tool.name);
			if (!grouped[namespace]) {
				grouped[namespace] = [];
			}
			grouped[namespace].push(tool);
		}

		// Sort tools within each namespace by name
		for (const namespace of Object.keys(grouped)) {
			grouped[namespace].sort((a, b) => a.name.localeCompare(b.name));
		}

		return grouped;
	}, [tools, searchQuery]);

	const namespaces = useMemo(
		() => Object.keys(toolsByNamespace).sort(),
		[toolsByNamespace],
	);

	const handleToolChange = (toolName: string, level: ToolAccessLevel) => {
		onChange({
			...config,
			[toolName]: level,
		});
	};

	if (isLoading) {
		return <ToolListSkeleton />;
	}

	if (tools.length === 0) {
		return <EmptyState message="No tools available" />;
	}

	return (
		<div className="space-y-4">
			{/* Search input */}
			<div className="relative">
				<Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
				<Input
					type="text"
					placeholder="Search tools..."
					value={searchQuery}
					onChange={(e) => setSearchQuery(e.target.value)}
					className="pl-9"
				/>
			</div>

			{/* Tool groups */}
			{namespaces.length === 0 ? (
				<EmptyState message="No tools match your search" />
			) : (
				<div className="space-y-4">
					{namespaces.map((namespace) => (
						<Card key={namespace}>
							<CardHeader>
								<CardTitle className="text-base capitalize">{namespace}</CardTitle>
							</CardHeader>
							<CardContent>
								<div className="divide-y">
									{toolsByNamespace[namespace].map((tool) => (
										<ToolRow
											key={tool.name}
											tool={tool}
											value={config[tool.name] || tool.accessLevel}
											onChange={(level) => handleToolChange(tool.name, level)}
										/>
									))}
								</div>
							</CardContent>
						</Card>
					))}
				</div>
			)}
		</div>
	);
}
