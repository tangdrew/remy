interface CodeBlockProps {
	code: string;
	language?: string;
	filename?: string;
}

export function CodeBlock({ code, filename }: CodeBlockProps) {
	return (
		<div className="rounded-lg overflow-hidden border">
			{filename && (
				<div className="bg-muted px-3 py-1.5 text-sm font-mono border-b">
					{filename}
				</div>
			)}
			<pre className="p-3 overflow-auto bg-slate-950 text-slate-50 text-sm">
				<code>{code}</code>
			</pre>
		</div>
	);
}
