/**
 * DiffView Component
 *
 * Render file diffs in terminal with inline or side-by-side modes
 */

import { TextAttributes } from "@opentui/core";
import { useEffect, useState } from "react";

export interface DiffViewProps {
  oldContent: string;
  newContent: string;
  filename?: string;
  mode?: "inline" | "side-by-side" | "auto";
}

type DiffLineType = "equal" | "insert" | "delete" | "modified";

interface DiffLine {
  type: DiffLineType;
  oldLineNum: number | null;
  newLineNum: number | null;
  content: string;
  oldContent?: string; // For modified lines in side-by-side
}

/**
 * Simple diff algorithm using longest common subsequence (LCS)
 * This is a basic implementation - for production, consider using a library like diff-match-patch
 */
function computeDiff(oldLines: string[], newLines: string[]): DiffLine[] {
  const result: DiffLine[] = [];

  // Build LCS table
  const m = oldLines.length;
  const n = newLines.length;
  const lcs: number[][] = Array(m + 1)
    .fill(0)
    .map(() => Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (oldLines[i - 1] === newLines[j - 1]) {
        lcs[i]![j] = (lcs[i - 1]?.[j - 1] ?? 0) + 1;
      } else {
        lcs[i]![j] = Math.max(lcs[i - 1]?.[j] ?? 0, lcs[i]?.[j - 1] ?? 0);
      }
    }
  }

  // Backtrack to build diff
  let i = m;
  let j = n;
  let oldLineNum = m;
  let newLineNum = n;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
      // Equal line
      result.unshift({
        type: "equal",
        oldLineNum,
        newLineNum,
        content: oldLines[i - 1] ?? "",
      });
      i--;
      j--;
      oldLineNum--;
      newLineNum--;
    } else if (
      j > 0 &&
      (i === 0 || (lcs[i]?.[j - 1] ?? 0) >= (lcs[i - 1]?.[j] ?? 0))
    ) {
      // Insert
      result.unshift({
        type: "insert",
        oldLineNum: null,
        newLineNum,
        content: newLines[j - 1] ?? "",
      });
      j--;
      newLineNum--;
    } else if (i > 0) {
      // Delete
      result.unshift({
        type: "delete",
        oldLineNum,
        newLineNum: null,
        content: oldLines[i - 1] ?? "",
      });
      i--;
      oldLineNum--;
    }
  }

  return result;
}

/**
 * Get terminal width from environment or default
 */
function getTerminalWidth(): number {
  return process.stdout.columns || 120;
}

/**
 * Determine if terminal is wide enough for side-by-side
 */
function shouldUseSideBySide(mode: DiffViewProps["mode"]): boolean {
  if (mode === "inline") return false;
  if (mode === "side-by-side") return true;
  // Auto mode: use side-by-side if terminal is wide enough
  return getTerminalWidth() > 120;
}

/**
 * Render inline diff view
 */
function InlineDiff({ lines }: { lines: DiffLine[] }) {
  return (
    <box flexDirection="column">
      {lines.map((line, idx) => {
        const lineNumStr =
          line.type === "insert"
            ? `    ${(line.newLineNum ?? 0).toString().padStart(4, " ")}`
            : line.type === "delete"
              ? `${(line.oldLineNum ?? 0).toString().padStart(4, " ")}    `
              : `${(line.oldLineNum ?? 0).toString().padStart(4, " ")} ${(line.newLineNum ?? 0).toString().padStart(4, " ")}`;

        const prefix =
          line.type === "insert" ? "+" : line.type === "delete" ? "-" : " ";

        const color =
          line.type === "insert"
            ? "green"
            : line.type === "delete"
              ? "red"
              : undefined;

        return (
          <box key={idx} flexDirection="row">
            <text attributes={TextAttributes.DIM}>{lineNumStr}</text>
            <text> </text>
            <text fg={color}>{prefix}</text>
            <text fg={color}>{line.content}</text>
          </box>
        );
      })}
    </box>
  );
}

/**
 * Render side-by-side diff view
 */
function SideBySideDiff({ lines }: { lines: DiffLine[] }) {
  const termWidth = getTerminalWidth();
  const columnWidth = Math.floor((termWidth - 5) / 2); // 5 for borders and spacing

  return (
    <box flexDirection="column">
      {/* Header */}
      <box flexDirection="row">
        <box
          width={columnWidth}
          borderStyle="single"
          borderColor="gray"
          padding={1}
        >
          <text attributes={TextAttributes.BOLD} fg="red">
            Old
          </text>
        </box>
        <text> </text>
        <box
          width={columnWidth}
          borderStyle="single"
          borderColor="gray"
          padding={1}
        >
          <text attributes={TextAttributes.BOLD} fg="green">
            New
          </text>
        </box>
      </box>

      {/* Lines */}
      {lines.map((line, idx) => {
        const oldLineNum =
          line.oldLineNum?.toString().padStart(4, " ") ?? "    ";
        const newLineNum =
          line.newLineNum?.toString().padStart(4, " ") ?? "    ";

        // Truncate content to fit column width
        const maxContentWidth = columnWidth - 6; // Account for line number and padding
        const truncate = (str: string) =>
          str.length > maxContentWidth
            ? str.substring(0, maxContentWidth - 3) + "..."
            : str;

        return (
          <box key={idx} flexDirection="row">
            {/* Old column */}
            <box
              width={columnWidth}
              borderStyle="single"
              borderColor={line.type === "delete" ? "red" : "gray"}
              padding={1}
            >
              {line.type !== "insert" && (
                <>
                  <text attributes={TextAttributes.DIM}>{oldLineNum}</text>
                  <text> </text>
                  <text fg={line.type === "delete" ? "red" : undefined}>
                    {truncate(line.oldContent ?? line.content)}
                  </text>
                </>
              )}
            </box>

            <text> </text>

            {/* New column */}
            <box
              width={columnWidth}
              borderStyle="single"
              borderColor={line.type === "insert" ? "green" : "gray"}
              padding={1}
            >
              {line.type !== "delete" && (
                <>
                  <text attributes={TextAttributes.DIM}>{newLineNum}</text>
                  <text> </text>
                  <text fg={line.type === "insert" ? "green" : undefined}>
                    {truncate(line.content)}
                  </text>
                </>
              )}
            </box>
          </box>
        );
      })}
    </box>
  );
}

export function DiffView({
  oldContent,
  newContent,
  filename,
  mode = "auto",
}: DiffViewProps) {
  const [diffLines, setDiffLines] = useState<DiffLine[]>([]);
  const [useSideBySide, setUseSideBySide] = useState(false);

  // Compute diff when content changes
  useEffect(() => {
    const oldLines = oldContent.split("\n");
    const newLines = newContent.split("\n");
    const lines = computeDiff(oldLines, newLines);
    setDiffLines(lines);
  }, [oldContent, newContent]);

  // Determine display mode
  useEffect(() => {
    setUseSideBySide(shouldUseSideBySide(mode));
  }, [mode]);

  // Count changes
  const stats = diffLines.reduce(
    (acc, line) => {
      if (line.type === "insert") acc.insertions++;
      if (line.type === "delete") acc.deletions++;
      return acc;
    },
    { insertions: 0, deletions: 0 },
  );

  return (
    <box flexDirection="column" width="100%">
      {/* Header with filename and stats */}
      {filename && (
        <box
          flexDirection="row"
          gap={2}
          marginBottom={1}
          padding={1}
          borderStyle="single"
          borderColor="blue"
        >
          <text attributes={TextAttributes.BOLD} fg="blue">
            {filename}
          </text>
          <text fg="green">+{stats.insertions}</text>
          <text fg="red">-{stats.deletions}</text>
        </box>
      )}

      {/* Diff content */}
      {diffLines.length === 0 ? (
        <box padding={1}>
          <text attributes={TextAttributes.DIM}>No changes</text>
        </box>
      ) : useSideBySide ? (
        <SideBySideDiff lines={diffLines} />
      ) : (
        <InlineDiff lines={diffLines} />
      )}
    </box>
  );
}
