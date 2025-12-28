/**
 * Remy Tracing Module
 *
 * Provides distributed tracing using Effect's built-in observability
 * with OpenTelemetry backend.
 *
 * Usage:
 * ```ts
 * import { Effect } from 'effect'
 * import { createTracingLayer } from '@remy/core/tracing'
 *
 * const TracingLive = createTracingLayer({
 *   serviceName: 'my-service',
 *   exporter: 'otlp'
 * })
 *
 * const myOperation = Effect.gen(function* () {
 *   yield* Effect.log("Starting")
 *   yield* Effect.annotateCurrentSpan("key", "value")
 *   return result
 * }).pipe(Effect.withSpan("myOperation"))
 *
 * Effect.runPromise(myOperation.pipe(Effect.provide(TracingLive)))
 * ```
 */

import { NodeSdk } from '@effect/opentelemetry'
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import {
  BatchLogRecordProcessor,
  ConsoleLogRecordExporter,
  SimpleLogRecordProcessor,
} from '@opentelemetry/sdk-logs'
import {
  BatchSpanProcessor,
  ConsoleSpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import { Effect, Layer } from 'effect'

// ============================================================
// Trace Context Propagation (W3C Trace Context)
// ============================================================

export const TRACE_PARENT_HEADER = 'traceparent'
export const TRACE_STATE_HEADER = 'tracestate'

/** Trace context for distributed tracing across services */
export interface TraceContext {
  traceId: string
  spanId: string
  traceFlags: number
  traceState?: string
}

/**
 * Parse W3C traceparent header
 */
export function parseTraceParent(header: string): TraceContext | null {
  const parts = header.split('-')
  if (parts.length < 4) return null

  const [version, traceId, spanId, flags] = parts
  if (version !== '00') return null
  if (!traceId || !spanId || !flags) return null
  if (traceId.length !== 32 || spanId.length !== 16) return null

  return {
    traceId,
    spanId,
    traceFlags: parseInt(flags, 16),
  }
}

/**
 * Format trace context as W3C traceparent header
 */
export function formatTraceParent(ctx: TraceContext): string {
  const flags = ctx.traceFlags.toString(16).padStart(2, '0')
  return `00-${ctx.traceId}-${ctx.spanId}-${flags}`
}

/**
 * Extract trace context from HTTP headers
 */
export function extractTraceContext(
  headers: Record<string, string | undefined>
): TraceContext | null {
  const traceparent = headers.traceparent ?? headers.Traceparent
  if (!traceparent) return null

  const ctx = parseTraceParent(traceparent)
  if (!ctx) return null

  const tracestate = headers.tracestate ?? headers.Tracestate
  if (tracestate) {
    ctx.traceState = tracestate
  }

  return ctx
}

/**
 * Inject trace context into HTTP headers
 */
export function injectTraceContext(ctx: TraceContext): Record<string, string> {
  const headers: Record<string, string> = {
    [TRACE_PARENT_HEADER]: formatTraceParent(ctx),
  }
  if (ctx.traceState) {
    headers[TRACE_STATE_HEADER] = ctx.traceState
  }
  return headers
}

/**
 * Create a new trace context
 */
export function createTraceContext(): TraceContext {
  return {
    traceId: crypto.randomUUID().replace(/-/g, ''),
    spanId: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    traceFlags: 1,
  }
}

// ============================================================
// Tracing Layer
// ============================================================

/** Tracing configuration */
export interface TracingConfig {
  serviceName: string
  /** 'console' | 'otlp' | 'none' */
  exporter?: 'console' | 'otlp' | 'none'
  /** OTLP endpoint (default: http://localhost:4318/v1/traces) */
  otlpEndpoint?: string
}

/**
 * Create the tracing layer for Effect
 *
 * Configures both trace and log exporters for full observability.
 * Logs are sent to Loki via OTLP, traces to Tempo.
 */
export function createTracingLayer(config: TracingConfig): Layer.Layer<never> {
  const { serviceName, exporter = 'none', otlpEndpoint } = config

  if (exporter === 'none') {
    return Layer.empty
  }

  return NodeSdk.layer(() => {
    // Trace processor
    const spanProcessor =
      exporter === 'console'
        ? new SimpleSpanProcessor(new ConsoleSpanExporter())
        : new BatchSpanProcessor(
            new OTLPTraceExporter({
              url: otlpEndpoint ?? 'http://localhost:4318/v1/traces',
            })
          )

    // Log processor - Effect.log() calls become OTLP log records
    const logRecordProcessor =
      exporter === 'console'
        ? new SimpleLogRecordProcessor(new ConsoleLogRecordExporter())
        : new BatchLogRecordProcessor(
            new OTLPLogExporter({
              url:
                otlpEndpoint?.replace('/v1/traces', '/v1/logs') ?? 'http://localhost:4318/v1/logs',
            })
          )

    return {
      resource: { serviceName },
      spanProcessor,
      logRecordProcessor,
    }
  })
}

/**
 * Create tracing layer from environment variables
 *
 * Env vars:
 * - OTEL_EXPORTER: 'console' | 'otlp' | 'none'
 * - OTEL_EXPORTER_OTLP_ENDPOINT: endpoint URL
 * - OTEL_SERVICE_NAME: service name override
 */
export function createTracingLayerFromEnv(defaultServiceName: string): Layer.Layer<never> {
  const exporter = (process.env.OTEL_EXPORTER as 'console' | 'otlp' | 'none') || 'none'
  const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT
  const serviceName = process.env.OTEL_SERVICE_NAME || defaultServiceName

  return createTracingLayer({ serviceName, exporter, otlpEndpoint })
}

// ============================================================
// Re-exports
// ============================================================

export { Effect, Layer }
