/**
 * Files route - Coming Soon placeholder
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 */

import { createFileRoute } from "@tanstack/react-router";
import { Folder } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

export const Route = createFileRoute("/files/")({
	component: FilesPage,
	// Zero doesn't support SSR
	ssr: false,
});

function FilesPage() {
	return (
		<div className="container mx-auto p-6">
			<div className="mb-6">
				<h1 className="text-3xl font-bold">Files</h1>
				<p className="text-muted-foreground mt-2">
					Browse and manage your files
				</p>
			</div>

			<EmptyState
				icon={Folder}
				title="Coming Soon"
				description="File management is under development. Soon you'll be able to browse, upload, and organize your files here."
			/>
		</div>
	);
}
