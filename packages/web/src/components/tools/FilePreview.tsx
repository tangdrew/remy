import { FileCode } from "lucide-react";

interface FilePreviewProps {
	path: string;
	content?: string;
}

export function FilePreview({ path, content }: FilePreviewProps) {
	return (
		<div className="border rounded-lg overflow-hidden">
			<div className="flex items-center gap-2 bg-muted px-3 py-2 border-b">
				<FileCode className="w-4 h-4" />
				<span className="font-mono text-sm">{path}</span>
			</div>
			{content && (
				<pre className="p-3 overflow-auto text-sm max-h-64">{content}</pre>
			)}
		</div>
	);
}
