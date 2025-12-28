/**
 * Remy Tracing Module
 *
 * Provides distributed tracing infrastructure using Effect's built-in
 * observability with OpenTelemetry backend.
 *
 * Key concepts:
 * - Use Effect.withSpan() to create traced operations
 * - Use Effect.log() inside spans - logs become span events
 * - Use Effect.annotateCurrentSpan() to add metadata
 * - Spans automatically nest based on Effect composition
 *
 * @example
 * ```ts
 * import { Effect } from 'effect'
 *
 * const myOperation = Effect.gen(function* () {
 *   yield* Effect.log("Starting operation")
 *   yield* Effect.annotateCurrentSpan("userId", "123")
 *   // ... do work
 *   yield* Effect.log("Operation complete")
 * }).pipe(Effect.withSpan("myOperation"))
 * ```
 */

import { NodeSdk } from '@effect/opentelemetry'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import {
  BatchSpanProcessor,
  ConsoleSpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import { Effect, Layer } from 'effect'

// ============================================================
// Trace Context Propagation (W3C Trace Context)
// ============================================================

/** Headers used for trace context propagation */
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
 * Format: version-traceId-spanId-traceFlags (e.g., "00-abc123...-def456...-01")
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
 * Create a new trace context (for starting a new trace)
 */
export function createTraceContext(): TraceContext {
  return {
    traceId: crypto.randomUUID().replace(/-/g, ''),
    spanId: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    traceFlags: 1, // Sampled
  }
}

// ============================================================
// Tracing Layer Configuration
// ============================================================

/** Tracing configuration options */
export interface TracingConfig {
  /** Service name for traces */
  serviceName: string
  /**
   * Exporter type:
   * - 'console': Print to console (for debugging)
   * - 'otlp': Export to OTLP endpoint (Grafana, Jaeger, etc.)
   * - 'none': Disable tracing
   */
  exporter?: 'console' | 'otlp' | 'none'
  /** OTLP endpoint URL (default: http://localhost:4318/v1/traces) */
  otlpEndpoint?: string
}

/**
 * Create the tracing layer for Effect
 *
 * This layer should be provided to your Effect runtime to enable
 * distributed tracing with OpenTelemetry.
 *
 * @example
 * ```ts
 * const program = myEffect.pipe(
 *   Effect.provide(createTracingLayer({
 *     serviceName: 'my-service',
 *     exporter: 'otlp'
 *   }))
 * )
 * ```
 */
export function createTracingLayer(config: TracingConfig): Layer.Layer<never> {
  const { serviceName, exporter = 'none', otlpEndpoint } = config

  if (exporter === 'none') {
    return Layer.empty
  }

  return NodeSdk.layer(() => {
    const spanProcessor =
      exporter === 'console'
        ? new SimpleSpanProcessor(new ConsoleSpanExporter())
        : new BatchSpanProcessor(
            new OTLPTraceExporter({
              url: otlpEndpoint ?? 'http://localhost:4318/v1/traces',
            })
          )

    return {
      resource: { serviceName },
      spanProcessor,
    }
  })
}

/**
 * Get tracing layer from environment variables
 *
 * Environment variables:
 * - OTEL_EXPORTER: 'console' | 'otlp' | 'none' (default: 'none')
 * - OTEL_EXPORTER_OTLP_ENDPOINT: OTLP endpoint URL
 * - OTEL_SERVICE_NAME: Service name (falls back to provided default)
 */
export function createTracingLayerFromEnv(defaultServiceName: string): Layer.Layer<never> {
  const exporter = (process.env.OTEL_EXPORTER as 'console' | 'otlp' | 'none') || 'none'
  const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT
  const serviceName = process.env.OTEL_SERVICE_NAME || defaultServiceName

  return createTracingLayer({ serviceName, exporter, otlpEndpoint })
}

// ============================================================
// Effect Tracing Helpers
// ============================================================

/**
 * Create a traced effect from an async function
 *
 * This is a convenience wrapper for Promise-based code that you want to trace.
 * For new code, prefer using Effect.gen with Effect.withSpan directly.
 *
 * @example
 * ```ts
 * const fetchUser = traced("fetchUser", { userId }, async () => {
 *   return await db.users.findById(userId)
 * })
 * ```
 */
export function traced<A>(
  spanName: string,
  attributes: Record<string, string | number | boolean>,
  fn: () => Promise<A>
): Effect.Effect<A, Error> {
  return Effect.tryPromise({
    try: fn,
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  }).pipe(
    Effect.tap(() => Effect.annotateCurrentSpan(attributes)),
    Effect.withSpan(spanName)
  )
}

/**
 * Annotate the current span with multiple attributes at once
 */
export function annotateSpan(
  attributes: Record<string, string | number | boolean>
): Effect.Effect<void> {
  return Effect.annotateCurrentSpan(attributes)
}

// ============================================================
// Legacy Compatibility Layer
// ============================================================

// Global tracing layer for legacy runWithSpan API
let globalTracingLayer: Layer.Layer<never> | null = null

/**
 * Initialize tracing (legacy API for backwards compatibility)
 *
 * @deprecated Use createTracingLayer and provide it to your Effect runtime instead
 */
export function initTracing(config: TracingConfig | string): void {
  const opts: TracingConfig = typeof config === 'string' ? { serviceName: config } : config
  globalTracingLayer = createTracingLayer({
    ...opts,
    // Map old 'memory' to 'none' (we don't support in-memory anymore)
    exporter: opts.exporter === 'memory' ? 'none' : opts.exporter,
  } as TracingConfig)
  console.log(
    `[tracing] Initialized with ${opts.exporter ?? 'none'} exporter for ${opts.serviceName}`
  )
}

/**
 * Promise-based span wrapper (legacy API for backwards compatibility)
 *
 * @deprecated Use Effect.withSpan() with Effect.gen() instead
 */
export interface SpanHandle {
  addAttribute(key: string, value: string | number | boolean): void
  addEvent(name: string, attributes?: Record<string, string | number | boolean>): void
  getTraceContext(): TraceContext
}

export interface SpanOptions {
  name: string
  component?: string
  attributes?: Record<string, string | number | boolean>
  parentContext?: TraceContext
}

/**
 * Run a Promise-based function with tracing (legacy API)
 *
 * @deprecated Use Effect.gen() with Effect.withSpan() instead
 */
export async function runWithSpan<T>(
  options: SpanOptions,
  fn: (handle: SpanHandle) => Promise<T>
): Promise<T> {
  const { name, component = 'remy', attributes = {} } = options
  const spanName = component ? `${component}.${name}` : name

  // Create a simple handle that just tracks attributes
  const collectedAttributes: Record<string, string | number | boolean> = { ...attributes }
  const handle: SpanHandle = {
    addAttribute(key, value) {
      collectedAttributes[key] = value
    },
    addEvent(_name, _attrs) {
      // Events are not supported in legacy mode
    },
    getTraceContext() {
      // Return a dummy trace context in legacy mode
      return {
        traceId: crypto.randomUUID().replace(/-/g, ''),
        spanId: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
        traceFlags: 1,
      }
    },
  }

  // Run the function within an Effect span
  const effect = Effect.tryPromise({
    try: () => fn(handle),
    catch: (e) => e,
  }).pipe(
    Effect.tap(() => Effect.annotateCurrentSpan(collectedAttributes)),
    Effect.withSpan(spanName),
    Effect.catchAll((e) => Effect.fail(e))
  )

  // Run with the global tracing layer if available
  if (globalTracingLayer) {
    return Effect.runPromise(effect.pipe(Effect.provide(globalTracingLayer))) as Promise<T>
  }
  return Effect.runPromise(effect) as Promise<T>
}

// ============================================================
// Re-exports for convenience
// ============================================================

// Re-export Effect's tracing utilities so users don't need to import from both places
export {
  Effect,
  Layer,
  // These are the key tracing functions from Effect:
  // - Effect.withSpan(name) - wrap an effect in a span
  // - Effect.annotateCurrentSpan(key, value) - add metadata to current span
  // - Effect.log(...messages) - log messages (become span events)
  // - Effect.logDebug/logInfo/logWarning/logError - log at specific levels
}
