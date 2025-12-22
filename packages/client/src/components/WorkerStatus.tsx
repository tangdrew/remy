/**
 * WorkerStatus Component
 *
 * Displays connected workers and their status
 */

import { TextAttributes } from "@opentui/core";
import type { Worker } from "@remy/core";
import { useEffect, useState } from "react";
import { getState, type State, subscribe } from "../store";
import { useWorkers } from "../hooks/useLiveStore";

/**
 * Get status color
 */
function getStatusColor(status: string): string {
  switch (status) {
    case "online":
      return "green";
    case "offline":
      return "red";
    case "busy":
      return "yellow";
    default:
      return "gray";
  }
}

/**
 * Get status icon
 */
function getStatusIcon(status: string): string {
  switch (status) {
    case "online":
      return "*";
    case "offline":
      return "x";
    case "busy":
      return "~";
    default:
      return "?";
  }
}

/**
 * Count tools for a worker
 */
function getToolCount(worker: Worker): number {
  if (Array.isArray(worker.tools)) {
    return worker.tools.length;
  }
  return 0;
}

export function WorkerStatus() {
  const [state, setState] = useState<State>(getState());
  const [isExpanded, setIsExpanded] = useState(false);

  // Subscribe to store changes for UI state only
  useEffect(() => {
    return subscribe(() => setState(getState()));
  }, []);

  const { connectionState } = state;

  // Get workers from LiveStore (reactive)
  const workers = useWorkers();

  const onlineWorkers = workers.filter((w) => w.status === "online");
  const totalTools = onlineWorkers.reduce((sum, w) => sum + getToolCount(w), 0);

  return (
    <box
      flexDirection="column"
      borderStyle="single"
      border={["top"]}
      paddingTop={1}
    >
      {/* Connection status */}
      <box paddingLeft={1} paddingRight={1} marginBottom={1}>
        <text attributes={TextAttributes.BOLD}>Status: </text>
        <text fg={connectionState === "connected" ? "green" : "yellow"}>
          {connectionState}
        </text>
      </box>

      {/* Workers header */}
      <box paddingLeft={1} paddingRight={1}>
        <text attributes={TextAttributes.DIM}>
          Workers: {onlineWorkers.length}/{workers.length} | Tools: {totalTools}
        </text>
      </box>

      {/* Worker list */}
      <box
        flexDirection="column"
        paddingLeft={1}
        paddingRight={1}
        marginTop={1}
      >
        {workers.length === 0 ? (
          <text attributes={TextAttributes.DIM}>No workers registered</text>
        ) : (
          (isExpanded ? workers : workers.slice(0, 3)).map((worker) => (
            <box key={worker.id}>
              <text fg={getStatusColor(worker.status)}>
                {getStatusIcon(worker.status)}{" "}
              </text>
              <text>{worker.name || worker.id.slice(0, 12)}</text>
              <text attributes={TextAttributes.DIM}>
                {" "}
                ({getToolCount(worker)})
              </text>
            </box>
          ))
        )}

        {workers.length > 3 && (
          <box onMouseDown={() => setIsExpanded(!isExpanded)}>
            <text attributes={TextAttributes.DIM}>
              {isExpanded ? "[-] show less" : `[+] ${workers.length - 3} more`}
            </text>
          </box>
        )}
      </box>
    </box>
  );
}
