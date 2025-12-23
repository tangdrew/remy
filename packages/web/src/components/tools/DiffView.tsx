interface DiffViewProps {
	diff: string;
	filename?: string;
}

export function DiffView({ diff, filename }: DiffViewProps) {
	const lines = diff.split("\n");
	return (
		<div className="rounded-lg overflow-hidden border font-mono text-sm">
			{filename && (
				<div className="bg-muted px-3 py-1.5 border-b">{filename}</div>
			)}
			<div className="overflow-auto">
				{lines.map((line, i) => (
					<div
						key={`${i}-${line.substring(0, 20)}`}
						className={getLineClass(line)}
					>
						{line || " "}
					</div>
				))}
			</div>
		</div>
	);
}

function getLineClass(line: string): string {
	if (line.startsWith("+"))
		return "bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-200 px-3";
	if (line.startsWith("-"))
		return "bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-200 px-3";
	return "px-3";
}
