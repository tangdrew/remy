/**
 * Client Protocol - Messages between Hub and Client
 *
 * Hub → Client: Events (messages, tool status, approvals, thread completion)
 * Client → Hub: Commands (send message, resolve approval, cancel thread)
 */

import type { Approval, Message, Thread, ToolError, Worker } from "../types";

// ============================================================================
// Hub → Client Events
// ============================================================================

/**
 * Event sent when a new message is added to a thread
 */
export interface MessageEvent {
  type: "message";
  message: Message;
}

/**
 * Event sent when a tool call is initiated
 */
export interface ToolCallingEvent {
  type: "tool.calling";
  callId: string;
  tool: string;
}

/**
 * Event sent when a tool call completes
 */
export interface ToolResultEvent {
  type: "tool.result";
  callId: string;
  result?: unknown;
  error?: ToolError;
}

/**
 * Event sent when assistant streaming starts
 */
export interface AssistantStreamingStartEvent {
  type: "assistant.streaming.start";
  threadId: string;
}

/**
 * Event sent for each chunk of assistant streaming response
 */
export interface AssistantStreamingDeltaEvent {
  type: "assistant.streaming.delta";
  threadId: string;
  delta: string;
}

/**
 * Event sent when assistant streaming completes
 */
export interface AssistantStreamingEndEvent {
  type: "assistant.streaming.end";
  threadId: string;
}

/**
 * Event sent for tool progress updates
 */
export interface ToolProgressEvent {
  type: "tool.progress";
  callId: string;
  progress: number; // 0-100
  message?: string;
}

/**
 * Event sent when a tool call requires approval
 */
export interface ApprovalRequestedEvent {
  type: "approval.requested";
  approval: Approval;
}

/**
 * Event sent when a new thread is created
 */
export interface ThreadCreatedEvent {
  type: "thread.created";
  thread: Thread;
}

/**
 * Event sent when a thread completes
 */
export interface ThreadCompletedEvent {
  type: "thread.completed";
  threadId: string;
}

/**
 * Event sent when a thread is cancelled
 */
export interface ThreadCancelledEvent {
  type: "thread.cancelled";
  threadId: string;
}

/**
 * Event sent when client subscribes to a thread
 */
export interface ThreadSubscribedEvent {
  type: "thread.subscribed";
  threadId: string;
}

/**
 * Event sent when client unsubscribes from a thread
 */
export interface ThreadUnsubscribedEvent {
  type: "thread.unsubscribed";
  threadId: string;
}

/**
 * Event sent when an error occurs
 */
export interface ErrorEvent {
  type: "error";
  message: string;
  threadId?: string;
}

/**
 * Event sent with worker status updates
 */
export interface WorkerStatusEvent {
  type: "worker.status";
  workers: Worker[];
}

/**
 * All events that can be sent from Hub to Client
 */
export type ClientEvent =
  | MessageEvent
  | ToolCallingEvent
  | ToolResultEvent
  | ApprovalRequestedEvent
  | ThreadCreatedEvent
  | ThreadCompletedEvent
  | ThreadCancelledEvent
  | ThreadSubscribedEvent
  | ThreadUnsubscribedEvent
  | ErrorEvent
  | WorkerStatusEvent
  | AssistantStreamingStartEvent
  | AssistantStreamingDeltaEvent
  | AssistantStreamingEndEvent
  | ToolProgressEvent;

// ============================================================================
// Client → Hub Commands
// ============================================================================

/**
 * Command to send a message to a thread
 */
export interface MessageSendCommand {
  type: "message.send";
  threadId?: string;
  content: string;
}

/**
 * Command to resolve a pending approval
 */
export interface ApprovalResolveCommand {
  type: "approval.resolve";
  approvalId: string;
  decision: "approved" | "denied";
}

/**
 * Command to cancel a running thread
 */
export interface ThreadCancelCommand {
  type: "thread.cancel";
  threadId: string;
}

/**
 * Command to subscribe to a thread
 */
export interface ThreadSubscribeCommand {
  type: "thread.subscribe";
  threadId: string;
}

/**
 * Command to unsubscribe from a thread
 */
export interface ThreadUnsubscribeCommand {
  type: "thread.unsubscribe";
  threadId: string;
}

/**
 * All commands that can be sent from Client to Hub
 */
export type ClientCommand =
  | MessageSendCommand
  | ApprovalResolveCommand
  | ThreadCancelCommand
  | ThreadSubscribeCommand
  | ThreadUnsubscribeCommand;

// ============================================================================
// Type Guards
// ============================================================================

export function isMessageEvent(event: ClientEvent): event is MessageEvent {
  return event.type === "message";
}

export function isToolCallingEvent(
  event: ClientEvent,
): event is ToolCallingEvent {
  return event.type === "tool.calling";
}

export function isToolResultEvent(
  event: ClientEvent,
): event is ToolResultEvent {
  return event.type === "tool.result";
}

export function isApprovalRequestedEvent(
  event: ClientEvent,
): event is ApprovalRequestedEvent {
  return event.type === "approval.requested";
}

export function isThreadCreatedEvent(
  event: ClientEvent,
): event is ThreadCreatedEvent {
  return event.type === "thread.created";
}

export function isThreadCompletedEvent(
  event: ClientEvent,
): event is ThreadCompletedEvent {
  return event.type === "thread.completed";
}

export function isWorkerStatusEvent(
  event: ClientEvent,
): event is WorkerStatusEvent {
  return event.type === "worker.status";
}

export function isMessageSendCommand(
  cmd: ClientCommand,
): cmd is MessageSendCommand {
  return cmd.type === "message.send";
}

export function isApprovalResolveCommand(
  cmd: ClientCommand,
): cmd is ApprovalResolveCommand {
  return cmd.type === "approval.resolve";
}

export function isThreadCancelCommand(
  cmd: ClientCommand,
): cmd is ThreadCancelCommand {
  return cmd.type === "thread.cancel";
}

export function isAssistantStreamingStartEvent(
  event: ClientEvent,
): event is AssistantStreamingStartEvent {
  return event.type === "assistant.streaming.start";
}

export function isAssistantStreamingDeltaEvent(
  event: ClientEvent,
): event is AssistantStreamingDeltaEvent {
  return event.type === "assistant.streaming.delta";
}

export function isAssistantStreamingEndEvent(
  event: ClientEvent,
): event is AssistantStreamingEndEvent {
  return event.type === "assistant.streaming.end";
}

export function isToolProgressEvent(
  event: ClientEvent,
): event is ToolProgressEvent {
  return event.type === "tool.progress";
}
