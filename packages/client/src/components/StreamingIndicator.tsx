/**
 * StreamingIndicator Component
 *
 * Animated indicator showing agent is thinking/working
 */

import { TextAttributes } from "@opentui/core";
import { useEffect, useState } from "react";

export interface StreamingIndicatorProps {
  isStreaming: boolean;
  label?: string;
}

// Animation frames - using braille spinner for smooth animation
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const FRAME_INTERVAL_MS = 100;

/**
 * Format elapsed time as MM:SS
 */
function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export function StreamingIndicator({
  isStreaming,
  label = "Thinking",
}: StreamingIndicatorProps) {
  const [frame, setFrame] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [startTime, setStartTime] = useState<number | null>(null);

  // Animation effect - cycle through spinner frames
  useEffect(() => {
    if (!isStreaming) {
      setFrame(0);
      setStartTime(null);
      setElapsed(0);
      return;
    }

    // Set start time when streaming begins
    if (startTime === null) {
      setStartTime(Date.now());
    }

    const intervalId = setInterval(() => {
      setFrame((f) => (f + 1) % SPINNER_FRAMES.length);
    }, FRAME_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [isStreaming, startTime]);

  // Elapsed time tracking
  useEffect(() => {
    if (!isStreaming || startTime === null) return;

    const intervalId = setInterval(() => {
      setElapsed(Date.now() - startTime);
    }, 1000);

    return () => clearInterval(intervalId);
  }, [isStreaming, startTime]);

  if (!isStreaming) return null;

  return (
    <box flexDirection="row" gap={1}>
      {/* Animated spinner */}
      <text fg="yellow">{SPINNER_FRAMES[frame]}</text>

      {/* Label with subtle pulsing effect (achieved through DIM attribute) */}
      <text fg="yellow" attributes={TextAttributes.DIM}>
        {label}...
      </text>

      {/* Elapsed time */}
      {elapsed > 0 && (
        <text fg="yellow" attributes={TextAttributes.DIM}>
          ({formatElapsed(elapsed)})
        </text>
      )}
    </box>
  );
}
