/**
 * ApprovalModal Component
 *
 * Modal overlay for approving/denying destructive tool calls
 */

import { TextAttributes } from "@opentui/core";
import { useEffect, useState } from "react";
import { getState, type State, subscribe, setFocusedPanel } from "../store";
import { useApprovals } from "../hooks/useLiveStore";

interface ApprovalModalProps {
  onApprove?: (approvalId: string) => void;
  onDeny?: (approvalId: string) => void;
  onKeyDown?: (handler: ((key: string) => void) | undefined) => void;
}

export function ApprovalModal({
  onApprove,
  onDeny,
  onKeyDown,
}: ApprovalModalProps) {
  const [state, setState] = useState<State>(getState());
  const [selectedButton, setSelectedButton] = useState<"approve" | "deny">(
    "deny",
  );

  // Subscribe to store changes for UI state only
  useEffect(() => {
    return subscribe(() => setState(getState()));
  }, []);

  const { focusedPanel } = state;

  // Get pending approvals from LiveStore (reactive)
  const pendingApprovals = useApprovals({ status: "pending" });

  const isFocused = focusedPanel === "approval";

  // No pending approvals
  if (pendingApprovals.length === 0) {
    return null;
  }

  // Get the first pending approval
  const approval = pendingApprovals[0]!;

  const handleApprove = () => {
    onApprove?.(approval.id);
    // LiveStore will automatically update approval status
    // Reset to deny for next approval
    setSelectedButton("deny");
    // If no more approvals, return focus to chat
    if (pendingApprovals.length <= 1) {
      setFocusedPanel("chat");
    }
  };

  const handleDeny = () => {
    onDeny?.(approval.id);
    // LiveStore will automatically update approval status
    // Reset to deny for next approval
    setSelectedButton("deny");
    // If no more approvals, return focus to chat
    if (pendingApprovals.length <= 1) {
      setFocusedPanel("chat");
    }
  };

  const handleDenyAll = () => {
    // Deny all pending approvals
    for (const pendingApproval of pendingApprovals) {
      onDeny?.(pendingApproval.id);
    }
    setSelectedButton("deny");
    // Return focus to chat
    setFocusedPanel("chat");
  };

  // Keyboard handler
  useEffect(() => {
    if (!isFocused || pendingApprovals.length === 0) return;

    const handler = (key: string) => {
      if (key === "tab") {
        // Toggle between approve and deny
        setSelectedButton((prev) => (prev === "approve" ? "deny" : "approve"));
      } else if (key === "a") {
        handleApprove();
      } else if (key === "d") {
        handleDeny();
      } else if (key === "escape") {
        handleDenyAll();
      }
    };

    // Register with parent
    onKeyDown?.(handler);

    return () => {
      onKeyDown?.(undefined);
    };
  }, [
    isFocused,
    pendingApprovals,
    selectedButton,
    onApprove,
    onDeny,
    onKeyDown,
  ]);

  // Format arguments for display
  const argsDisplay =
    typeof approval.arguments === "object"
      ? JSON.stringify(approval.arguments, null, 2)
      : String(approval.arguments);

  return (
    <box
      position="absolute"
      top={0}
      left={0}
      right={0}
      bottom={0}
      alignItems="center"
      justifyContent="center"
      backgroundColor="black"
    >
      <box
        flexDirection="column"
        borderStyle="double"
        borderColor={isFocused ? "yellow" : "gray"}
        padding={2}
        minWidth={50}
        maxWidth={80}
      >
        {/* Title */}
        <box marginBottom={1}>
          <text fg="yellow" attributes={TextAttributes.BOLD}>
            Approval Required
          </text>
        </box>

        {/* Tool info */}
        <box flexDirection="column" marginBottom={1}>
          <box>
            <text attributes={TextAttributes.DIM}>Tool: </text>
            <text fg="cyan" attributes={TextAttributes.BOLD}>
              {approval.tool}
            </text>
          </box>

          {approval.summary && (
            <box marginTop={1}>
              <text attributes={TextAttributes.DIM}>Summary: </text>
              <text>{approval.summary}</text>
            </box>
          )}
        </box>

        {/* Arguments */}
        <box flexDirection="column" marginBottom={1}>
          <text attributes={TextAttributes.DIM}>Arguments:</text>
          <box marginLeft={2} marginTop={1}>
            <text fg="gray">{argsDisplay}</text>
          </box>
        </box>

        {/* Warning */}
        <box marginBottom={1}>
          <text fg="red" attributes={TextAttributes.BOLD}>
            This action may be destructive.
          </text>
        </box>

        {/* Buttons */}
        <box justifyContent="center" gap={4}>
          <box
            padding={1}
            borderStyle="single"
            borderColor={selectedButton === "deny" ? "red" : "gray"}
            backgroundColor={
              selectedButton === "deny" && isFocused ? "red" : undefined
            }
            onMouseDown={handleDeny}
          >
            <text fg={selectedButton === "deny" ? "white" : "red"}>[D]eny</text>
          </box>

          <box
            padding={1}
            borderStyle="single"
            borderColor={selectedButton === "approve" ? "green" : "gray"}
            backgroundColor={
              selectedButton === "approve" && isFocused ? "green" : undefined
            }
            onMouseDown={handleApprove}
          >
            <text fg={selectedButton === "approve" ? "white" : "green"}>
              [A]pprove
            </text>
          </box>
        </box>

        {/* Pending count */}
        {pendingApprovals.length > 1 && (
          <box marginTop={1} justifyContent="center">
            <text attributes={TextAttributes.DIM}>
              +{pendingApprovals.length - 1} more pending
            </text>
          </box>
        )}

        {/* Help */}
        <box marginTop={1} justifyContent="center">
          <text attributes={TextAttributes.DIM}>
            Tab: switch | A: approve | D: deny | Esc: deny all
          </text>
        </box>
      </box>
    </box>
  );
}
