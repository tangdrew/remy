/**
 * Tool Icon Mapping
 *
 * Maps tool names to Lucide icons for consistent visual representation.
 */

import {
	FileOutput,
	FilePen,
	FileText,
	FolderSearch,
	Globe,
	type LucideIcon,
	Search,
	Terminal,
	Wrench,
} from "lucide-react";

/**
 * Get the appropriate icon for a tool
 *
 * @param toolName - The name of the tool (e.g., "mcp_bash")
 * @returns The corresponding Lucide icon component
 */
export function getToolIcon(toolName: string): LucideIcon {
	const iconMap: Record<string, LucideIcon> = {
		mcp_bash: Terminal,
		mcp_read: FileText,
		mcp_grep: Search,
		mcp_edit: FilePen,
		mcp_write: FileOutput,
		mcp_glob: FolderSearch,
		mcp_webfetch: Globe,
		'web-search_search': Search,
	};

	return iconMap[toolName] || Wrench;
}
