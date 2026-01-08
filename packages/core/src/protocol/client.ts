/**
 * Client Protocol - Messages between Hub and Client
 *
 * Hub → Client: Events (messages, tool status, approvals, thread completion)
 * Client → Hub: Commands (send message, resolve approval, cancel thread)
 */

import type { Approval, Message, Thread, ToolError, Worker } from '../types'

// ============================================================================
// Hub → Client Events
// ============================================================================

/**
 * Event sent when a new message is added to a thread
 */
export interface MessageEvent {
  type: 'message'
  message: Message
}

/**
 * Event sent when a tool call is initiated
 */
export interface ToolCallingEvent {
  type: 'tool.calling'
  callId: string
  tool: string
  arguments?: unknown
}

/**
 * Event sent when a tool call completes
 */
export interface ToolResultEvent {
  type: 'tool.result'
  callId: string
  result?: unknown
  error?: ToolError
}

/**
 * Event sent when assistant streaming starts
 */
export interface AssistantStreamingStartEvent {
  type: 'assistant.streaming.start'
  threadId: string
}

/**
 * Event sent for each chunk of assistant streaming response
 */
export interface AssistantStreamingDeltaEvent {
  type: 'assistant.streaming.delta'
  threadId: string
  delta: string
}

/**
 * Event sent when assistant streaming completes
 */
export interface AssistantStreamingEndEvent {
  type: 'assistant.streaming.end'
  threadId: string
}

/**
 * Event sent for tool progress updates
 */
export interface ToolProgressEvent {
  type: 'tool.progress'
  callId: string
  progress: number // 0-100
  message?: string
}

/**
 * Event sent when a tool call requires approval
 */
export interface ApprovalRequestedEvent {
  type: 'approval.requested'
  approval: Approval
}

/**
 * Event sent when reasoning starts
 */
export interface ReasoningStartEvent {
  type: 'reasoning.start'
  threadId: string
  reasoningId: string
}

/**
 * Event sent for each chunk of reasoning content
 */
export interface ReasoningDeltaEvent {
  type: 'reasoning.delta'
  threadId: string
  reasoningId: string
  delta: string
}

/**
 * Event sent when reasoning completes
 */
export interface ReasoningEndEvent {
  type: 'reasoning.end'
  threadId: string
  reasoningId: string
}

/**
 * Event sent when a source URL is referenced
 */
export interface SourceUrlEvent {
  type: 'source.url'
  threadId: string
  sourceId: string
  url: string
  title?: string
}

/**
 * Event sent when a source document is referenced
 */
export interface SourceDocumentEvent {
  type: 'source.document'
  threadId: string
  sourceId: string
  documentId: string
  title?: string
  mediaType?: string
}

/**
 * Event sent when a tool call requires approval (AI SDK compatible)
 */
export interface ToolApprovalRequestedEvent {
  type: 'tool.approval.requested'
  threadId: string
  toolCallId: string
  toolName: string
  input: unknown
  approval: {
    id: string
    expiresAt: string
  }
}

/**
 * Event sent when a multi-step turn starts a new step
 */
export interface StepStartEvent {
  type: 'step.start'
  threadId: string
  stepIndex: number
}

/**
 * Event sent when a multi-step turn completes a step
 */
export interface StepFinishEvent {
  type: 'step.finish'
  threadId: string
  stepIndex: number
  finishReason: string
}

/**
 * Event sent with usage and cost information after completion
 */
export interface UsageCostEvent {
  type: 'usage.cost'
  threadId: string
  usage: unknown
  cost: {
    total: number
    formatted: string
    isOAuth: boolean
  }
}

/**
 * Event sent when a new thread is created
 */
export interface ThreadCreatedEvent {
  type: 'thread.created'
  thread: Thread
}

/**
 * Event sent when a thread completes
 */
export interface ThreadCompletedEvent {
  type: 'thread.completed'
  threadId: string
}

/**
 * Event sent when a thread is cancelled
 */
export interface ThreadCancelledEvent {
  type: 'thread.cancelled'
  threadId: string
}

/**
 * Event sent when client subscribes to a thread
 */
export interface ThreadSubscribedEvent {
  type: 'thread.subscribed'
  threadId: string
}

/**
 * Event sent when client unsubscribes from a thread
 */
export interface ThreadUnsubscribedEvent {
  type: 'thread.unsubscribed'
  threadId: string
}

/**
 * Event sent when a thread is renamed
 */
export interface ThreadRenamedEvent {
  type: 'thread.renamed'
  threadId: string
  title: string
}

/**
 * Event sent when a thread is deleted
 */
export interface ThreadDeletedEvent {
  type: 'thread.deleted'
  threadId: string
}

/**
 * Event sent when an error occurs
 */
export interface ErrorEvent {
  type: 'error'
  message: string
  threadId?: string
}

/**
 * Event sent with worker status updates
 */
export interface WorkerStatusEvent {
  type: 'worker.status'
  workers: Worker[]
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
  | ThreadRenamedEvent
  | ThreadDeletedEvent
  | ErrorEvent
  | WorkerStatusEvent
  | AssistantStreamingStartEvent
  | AssistantStreamingDeltaEvent
  | AssistantStreamingEndEvent
  | ToolProgressEvent
  | ReasoningStartEvent
  | ReasoningDeltaEvent
  | ReasoningEndEvent
  | SourceUrlEvent
  | SourceDocumentEvent
  | ToolApprovalRequestedEvent
  | StepStartEvent
  | StepFinishEvent
  | UsageCostEvent

// ============================================================================
// Client → Hub Commands
// ============================================================================

/**
 * Command to send a message to a thread
 */
export interface MessageSendCommand {
  type: 'message.send'
  threadId?: string
  content: string
}

/**
 * Command to resolve a pending approval
 */
export interface ApprovalResolveCommand {
  type: 'approval.resolve'
  approvalId: string
  decision: 'approved' | 'denied'
}

/**
 * Command to cancel a running thread
 */
export interface ThreadCancelCommand {
  type: 'thread.cancel'
  threadId: string
}

/**
 * Command to subscribe to a thread
 */
export interface ThreadSubscribeCommand {
  type: 'thread.subscribe'
  threadId: string
}

/**
 * Command to unsubscribe from a thread
 */
export interface ThreadUnsubscribeCommand {
  type: 'thread.unsubscribe'
  threadId: string
}

/**
 * Command to rename a thread
 */
export interface ThreadRenameCommand {
  type: 'thread.rename'
  threadId: string
  title: string
}

/**
 * Command to delete a thread
 */
export interface ThreadDeleteCommand {
  type: 'thread.delete'
  threadId: string
}

/**
 * Command to create a new thread
 */
export interface ThreadCreateCommand {
  type: 'thread.create'
  id?: string
  title?: string
}

/**
 * Command to get a setting value
 */
export interface SettingsGetCommand {
  type: 'settings.get'
  key: string
}

/**
 * Command to update a setting value
 */
export interface SettingsUpdateCommand {
  type: 'settings.update'
  key: string
  value: unknown
}

/**
 * Command to get tool defaults
 */
export interface SettingsGetToolDefaultsCommand {
  type: 'settings.getToolDefaults'
}

/**
 * Command to update tool defaults
 */
export interface SettingsUpdateToolDefaultsCommand {
  type: 'settings.updateToolDefaults'
  toolDefaults: Record<string, 'disabled' | 'approval' | 'auto'>
}

/**
 * Command to list available tools
 */
export interface ToolsListCommand {
  type: 'tools.list'
  threadId?: string
}

/**
 * Command to update a thread's tool configuration
 */
export interface ThreadUpdateToolConfigCommand {
  type: 'thread.updateToolConfig'
  threadId: string
  toolConfig: Record<string, 'disabled' | 'approval' | 'auto'>
}

/**
 * All commands that can be sent from Client to Hub
 */
export type ClientCommand =
  | MessageSendCommand
  | ApprovalResolveCommand
  | ThreadCancelCommand
  | ThreadSubscribeCommand
  | ThreadUnsubscribeCommand
  | ThreadRenameCommand
  | ThreadDeleteCommand
  | ThreadCreateCommand
  | SettingsGetCommand
  | SettingsUpdateCommand
  | SettingsGetToolDefaultsCommand
  | SettingsUpdateToolDefaultsCommand
  | ToolsListCommand
  | ThreadUpdateToolConfigCommand

// ============================================================================
// Type Guards
// ============================================================================

export function isMessageEvent(event: ClientEvent): event is MessageEvent {
  return event.type === 'message'
}

export function isToolCallingEvent(event: ClientEvent): event is ToolCallingEvent {
  return event.type === 'tool.calling'
}

export function isToolResultEvent(event: ClientEvent): event is ToolResultEvent {
  return event.type === 'tool.result'
}

export function isApprovalRequestedEvent(event: ClientEvent): event is ApprovalRequestedEvent {
  return event.type === 'approval.requested'
}

export function isThreadCreatedEvent(event: ClientEvent): event is ThreadCreatedEvent {
  return event.type === 'thread.created'
}

export function isThreadCompletedEvent(event: ClientEvent): event is ThreadCompletedEvent {
  return event.type === 'thread.completed'
}

export function isWorkerStatusEvent(event: ClientEvent): event is WorkerStatusEvent {
  return event.type === 'worker.status'
}

export function isMessageSendCommand(cmd: ClientCommand): cmd is MessageSendCommand {
  return cmd.type === 'message.send'
}

export function isApprovalResolveCommand(cmd: ClientCommand): cmd is ApprovalResolveCommand {
  return cmd.type === 'approval.resolve'
}

export function isThreadCancelCommand(cmd: ClientCommand): cmd is ThreadCancelCommand {
  return cmd.type === 'thread.cancel'
}

export function isAssistantStreamingStartEvent(
  event: ClientEvent
): event is AssistantStreamingStartEvent {
  return event.type === 'assistant.streaming.start'
}

export function isAssistantStreamingDeltaEvent(
  event: ClientEvent
): event is AssistantStreamingDeltaEvent {
  return event.type === 'assistant.streaming.delta'
}

export function isAssistantStreamingEndEvent(
  event: ClientEvent
): event is AssistantStreamingEndEvent {
  return event.type === 'assistant.streaming.end'
}

export function isToolProgressEvent(event: ClientEvent): event is ToolProgressEvent {
  return event.type === 'tool.progress'
}

export function isReasoningStartEvent(event: ClientEvent): event is ReasoningStartEvent {
  return event.type === 'reasoning.start'
}

export function isReasoningDeltaEvent(event: ClientEvent): event is ReasoningDeltaEvent {
  return event.type === 'reasoning.delta'
}

export function isReasoningEndEvent(event: ClientEvent): event is ReasoningEndEvent {
  return event.type === 'reasoning.end'
}

export function isSourceUrlEvent(event: ClientEvent): event is SourceUrlEvent {
  return event.type === 'source.url'
}

export function isSourceDocumentEvent(event: ClientEvent): event is SourceDocumentEvent {
  return event.type === 'source.document'
}

export function isToolApprovalRequestedEvent(
  event: ClientEvent
): event is ToolApprovalRequestedEvent {
  return event.type === 'tool.approval.requested'
}

export function isStepStartEvent(event: ClientEvent): event is StepStartEvent {
  return event.type === 'step.start'
}

export function isStepFinishEvent(event: ClientEvent): event is StepFinishEvent {
  return event.type === 'step.finish'
}

export function isSettingsGetCommand(cmd: ClientCommand): cmd is SettingsGetCommand {
  return cmd.type === 'settings.get'
}

export function isSettingsUpdateCommand(cmd: ClientCommand): cmd is SettingsUpdateCommand {
  return cmd.type === 'settings.update'
}

export function isSettingsGetToolDefaultsCommand(
  cmd: ClientCommand
): cmd is SettingsGetToolDefaultsCommand {
  return cmd.type === 'settings.getToolDefaults'
}

export function isSettingsUpdateToolDefaultsCommand(
  cmd: ClientCommand
): cmd is SettingsUpdateToolDefaultsCommand {
  return cmd.type === 'settings.updateToolDefaults'
}

export function isToolsListCommand(cmd: ClientCommand): cmd is ToolsListCommand {
  return cmd.type === 'tools.list'
}
