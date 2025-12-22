/**
 * ToolDetails Component
 *
 * Collapsible component showing tool execution details
 */

import { TextAttributes } from "@opentui/core";
import { useEffect, useState } from "react";

export interface ToolCall {
  id: string;
  thread_id: string;
  tool: string;
  arguments: string; // JSON string
  worker_id: string | null;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  result: string | null; // JSON string
  error: string | null; // JSON string
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface ToolDetailsProps {
  toolCall: ToolCall;
  expanded?: boolean;
  onToggle?: () => void;
}

// Spinner frames for running status
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const FRAME_INTERVAL_MS = 100;

/**
 * Get status color based on tool call status
 */
function getStatusColor(
  status: ToolCall["status"],
): "yellow" | "cyan" | "green" | "red" {
  switch (status) {
    case "pending":
      return "yellow";
    case "running":
      return "cyan";
    case "completed":
      return "green";
    case "failed":
    case "cancelled":
      return "red";
  }
}

/**
 * Get status icon/indicator
 */
function getStatusIcon(status: ToolCall["status"]): string {
  switch (status) {
    case "pending":
      return "○";
    case "running":
      return "◐";
    case "completed":
      return "✓";
    case "failed":
      return "✗";
    case "cancelled":
      return "⊗";
  }
}

/**
 * Calculate duration in milliseconds
 */
function calculateDuration(toolCall: ToolCall): number | null {
  if (!toolCall.started_at) return null;

  const startTime = new Date(toolCall.started_at).getTime();
  const endTime = toolCall.completed_at
    ? new Date(toolCall.completed_at).getTime()
    : Date.now();

  return endTime - startTime;
}

/**
 * Format duration as human-readable string
 */
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
}

/**
 * Format JSON with indentation for display
 */
function formatJson(jsonString: string | null): string {
  if (!jsonString) return "N/A";
  try {
    const parsed = JSON.parse(jsonString);
    return JSON.stringify(parsed, null, 2);
  } catch {
    return jsonString;
  }
}

export function ToolDetails({
  toolCall,
  expanded = false,
  onToggle,
}: ToolDetailsProps) {
  const [frame, setFrame] = useState(0);
  const [currentDuration, setCurrentDuration] = useState<number | null>(null);

  // Spinner animation for running status
  useEffect(() => {
    if (toolCall.status !== "running") {
      setFrame(0);
      return;
    }

    const intervalId = setInterval(() => {
      setFrame((f) => (f + 1) % SPINNER_FRAMES.length);
    }, FRAME_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [toolCall.status]);

  // Update duration while running
  useEffect(() => {
    if (toolCall.status !== "running") {
      setCurrentDuration(calculateDuration(toolCall));
      return;
    }

    // Update every second
    const intervalId = setInterval(() => {
      setCurrentDuration(calculateDuration(toolCall));
    }, 1000);

    return () => clearInterval(intervalId);
  }, [toolCall.status, toolCall.started_at, toolCall.completed_at]);

  const statusColor = getStatusColor(toolCall.status);
  const duration = currentDuration ?? calculateDuration(toolCall);

  return (
    <box flexDirection="column" marginBottom={1}>
      {/* Header - always visible */}
      <box flexDirection="row" gap={1}>
        {/* Expand/collapse indicator */}
        <text attributes={TextAttributes.DIM}>{expanded ? "▼" : "▶"}</text>

        {/* Status indicator */}
        <text fg={statusColor}>
          {toolCall.status === "running"
            ? SPINNER_FRAMES[frame]
            : getStatusIcon(toolCall.status)}
        </text>

        {/* Tool name */}
        <text attributes={TextAttributes.BOLD}>{toolCall.tool}</text>

        {/* Status label */}
        <text fg={statusColor} attributes={TextAttributes.DIM}>
          [{toolCall.status}]
        </text>

        {/* Duration */}
        {duration !== null && (
          <text attributes={TextAttributes.DIM}>
            {formatDuration(duration)}
          </text>
        )}
      </box>

      {/* Expanded details */}
      {expanded && (
        <box flexDirection="column" marginLeft={4} marginTop={1}>
          {/* ID */}
          <box flexDirection="row" gap={1}>
            <text attributes={TextAttributes.DIM}>ID:</text>
            <text>{toolCall.id}</text>
          </box>

          {/* Worker ID */}
          {toolCall.worker_id && (
            <box flexDirection="row" gap={1}>
              <text attributes={TextAttributes.DIM}>Worker:</text>
              <text>{toolCall.worker_id}</text>
            </box>
          )}

          {/* Arguments */}
          <box flexDirection="column" marginTop={1}>
            <text attributes={TextAttributes.DIM}>Arguments:</text>
            <box
              marginLeft={2}
              marginTop={1}
              borderStyle="single"
              borderColor="gray"
              padding={1}
            >
              <text>{formatJson(toolCall.arguments)}</text>
            </box>
          </box>

          {/* Result (if completed) */}
          {toolCall.status === "completed" && toolCall.result && (
            <box flexDirection="column" marginTop={1}>
              <text fg="green" attributes={TextAttributes.DIM}>
                Result:
              </text>
              <box
                marginLeft={2}
                marginTop={1}
                borderStyle="single"
                borderColor="green"
                padding={1}
              >
                <text>{formatJson(toolCall.result)}</text>
              </box>
            </box>
          )}

          {/* Error (if failed) */}
          {(toolCall.status === "failed" || toolCall.status === "cancelled") &&
            toolCall.error && (
              <box flexDirection="column" marginTop={1}>
                <text fg="red" attributes={TextAttributes.DIM}>
                  Error:
                </text>
                <box
                  marginLeft={2}
                  marginTop={1}
                  borderStyle="single"
                  borderColor="red"
                  padding={1}
                >
                  <text fg="red">{formatJson(toolCall.error)}</text>
                </box>
              </box>
            )}

          {/* Timestamps */}
          <box flexDirection="column" marginTop={1}>
            <text attributes={TextAttributes.DIM}>
              Created: {new Date(toolCall.created_at).toLocaleString()}
            </text>
            {toolCall.started_at && (
              <text attributes={TextAttributes.DIM}>
                Started: {new Date(toolCall.started_at).toLocaleString()}
              </text>
            )}
            {toolCall.completed_at && (
              <text attributes={TextAttributes.DIM}>
                Completed: {new Date(toolCall.completed_at).toLocaleString()}
              </text>
            )}
          </box>
        </box>
      )}
    </box>
  );
}
