/**
 * Remy Tracing Module
 *
 * Provides distributed tracing infrastructure using Effect.ts with OpenTelemetry backend.
 * Enables trace context propagation between hub and worker for end-to-end visibility.
 *
 * Design: Deep module
 * - Simple interface: withSpan(), propagateContext(), extractContext()
 * - Hides: OpenTelemetry setup, Effect layers, context propagation details
 */

import * as otelApi from '@opentelemetry/api'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { Resource } from '@opentelemetry/resources'
import {
  BatchSpanProcessor,
  BasicTracerProvider,
  ConsoleSpanExporter,
  InMemorySpanExporter,
  type ReadableSpan,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions'
import { Context, Effect } from 'effect'

// ============================================================
// Trace Context Propagation (W3C Trace Context)
// ============================================================

/** Headers used for trace context propagation */
export const TRACE_PARENT_HEADER = 'traceparent'
export const TRACE_STATE_HEADER = 'tracestate'

/** Trace context extracted from/injected into HTTP headers */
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
  if (version !== '00') return null // Only support version 00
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

// ============================================================
// OpenTelemetry Provider Setup
// ============================================================

let provider: BasicTracerProvider | null = null
let memoryExporter: InMemorySpanExporter | null = null

/** Tracing configuration options */
export interface TracingConfig {
  /** Service name for traces */
  serviceName: string
  /**
   * Exporter type:
   * - 'memory': In-memory only (for testing)
   * - 'console': Print to console
   * - 'otlp': Export to OTLP endpoint (Grafana, Jaeger, etc.)
   */
  exporter?: 'memory' | 'console' | 'otlp'
  /** OTLP endpoint URL (default: http://localhost:4318/v1/traces) */
  otlpEndpoint?: string
}

/**
 * Initialize the OpenTelemetry tracer provider
 * Call this once at application startup
 *
 * @example
 * ```ts
 * // Basic initialization (in-memory only)
 * initTracing({ serviceName: 'remy-hub' })
 *
 * // With OTLP export to Grafana stack
 * initTracing({
 *   serviceName: 'remy-hub',
 *   exporter: 'otlp',
 *   otlpEndpoint: 'http://localhost:4318/v1/traces'
 * })
 * ```
 */
export function initTracing(config: TracingConfig | string): void {
  if (provider) return // Already initialized

  // Support legacy string-only API
  const opts: TracingConfig = typeof config === 'string' ? { serviceName: config } : config

  const { serviceName, exporter = 'memory', otlpEndpoint } = opts

  provider = new BasicTracerProvider({
    resource: new Resource({
      [ATTR_SERVICE_NAME]: serviceName,
    }),
  })

  // Configure exporter based on config
  switch (exporter) {
    case 'console':
      provider.addSpanProcessor(new SimpleSpanProcessor(new ConsoleSpanExporter()))
      break

    case 'otlp': {
      const otlpExporter = new OTLPTraceExporter({
        url: otlpEndpoint ?? 'http://localhost:4318/v1/traces',
      })
      // Use BatchSpanProcessor for better performance with OTLP
      provider.addSpanProcessor(new BatchSpanProcessor(otlpExporter))
      break
    }

    case 'memory':
    default:
      memoryExporter = new InMemorySpanExporter()
      provider.addSpanProcessor(new SimpleSpanProcessor(memoryExporter))
      break
  }

  provider.register()
  console.log(`[tracing] Initialized with ${exporter} exporter for ${serviceName}`)
}

/**
 * Get finished spans (for testing/debugging)
 * Only works with 'memory' exporter
 */
export function getFinishedSpans(): ReadableSpan[] {
  return memoryExporter?.getFinishedSpans() ?? []
}

/**
 * Clear finished spans (for testing)
 * Only works with 'memory' exporter
 */
export function clearSpans(): void {
  memoryExporter?.reset()
}

/**
 * Shutdown tracing
 */
export async function shutdownTracing(): Promise<void> {
  if (provider) {
    await provider.shutdown()
    provider = null
    exporter = null
  }
}

// ============================================================
// Effect Tracing Service
// ============================================================

/** Current span context for Effect-based operations */
export class SpanContext extends Context.Tag('SpanContext')<
  SpanContext,
  { span: otelApi.Span; traceContext: TraceContext }
>() {}

/**
 * Get the OpenTelemetry tracer
 */
function getTracer(name: string = 'remy'): otelApi.Tracer {
  return otelApi.trace.getTracer(name)
}

/**
 * Generate a random hex string for IDs
 */
function randomHex(length: number): string {
  const bytes = new Uint8Array(length / 2)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Create a new trace context (for starting a new trace)
 */
export function createTraceContext(): TraceContext {
  return {
    traceId: randomHex(32),
    spanId: randomHex(16),
    traceFlags: 1, // Sampled
  }
}

/**
 * Create a child trace context (for continuing a trace)
 */
export function createChildContext(parent: TraceContext): TraceContext {
  return {
    traceId: parent.traceId,
    spanId: randomHex(16),
    traceFlags: parent.traceFlags,
    traceState: parent.traceState,
  }
}

// ============================================================
// Effect-based Span Wrappers
// ============================================================

export interface SpanOptions {
  /** Span name (will be prefixed with component name) */
  name: string
  /** Component creating the span (hub, worker, etc.) */
  component?: string
  /** Additional attributes to attach to the span */
  attributes?: Record<string, string | number | boolean>
  /** Parent trace context (for distributed tracing) */
  parentContext?: TraceContext
}

/**
 * Wrap an Effect with a traced span
 *
 * This creates an OpenTelemetry span around the effect execution and
 * provides the span context to child effects via the SpanContext service.
 *
 * @example
 * ```ts
 * const result = await Effect.runPromise(
 *   withSpan({ name: 'handleRequest', component: 'hub' },
 *     Effect.gen(function* () {
 *       yield* Effect.log('Processing...')
 *       return { status: 'ok' }
 *     })
 *   )
 * )
 * ```
 */
export function withSpan<A, E, R>(
  options: SpanOptions,
  effect: Effect.Effect<A, E, R>
): Effect.Effect<A, E, Exclude<R, SpanContext>> {
  const { name, component = 'remy', attributes = {}, parentContext } = options
  const spanName = `${component}.${name}`

  return Effect.gen(function* () {
    const tracer = getTracer(component)

    // Create parent context if provided
    let parentOtelContext: otelApi.Context | undefined
    if (parentContext) {
      const spanContext: otelApi.SpanContext = {
        traceId: parentContext.traceId,
        spanId: parentContext.spanId,
        traceFlags: parentContext.traceFlags,
        isRemote: true,
      }
      parentOtelContext = otelApi.trace.setSpanContext(otelApi.context.active(), spanContext)
    }

    // Start span
    const span = tracer.startSpan(spanName, { attributes }, parentOtelContext)

    // Get trace context for this span
    const otelSpanContext = span.spanContext()
    const traceContext: TraceContext = {
      traceId: otelSpanContext.traceId,
      spanId: otelSpanContext.spanId,
      traceFlags: otelSpanContext.traceFlags,
    }

    try {
      // Run the effect with span context
      const result = yield* Effect.provideService(effect, SpanContext, { span, traceContext })

      span.setStatus({ code: otelApi.SpanStatusCode.OK })
      return result
    } catch (error) {
      span.setStatus({
        code: otelApi.SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : String(error),
      })
      span.recordException(error instanceof Error ? error : new Error(String(error)))
      throw error
    } finally {
      span.end()
    }
  })
}

/**
 * Get current span context from Effect context
 * Use this to access the current trace context for propagation
 */
export function getCurrentSpanContext(): Effect.Effect<
  { span: otelApi.Span; traceContext: TraceContext },
  never,
  SpanContext
> {
  return SpanContext
}

/**
 * Add an attribute to the current span
 */
export function addSpanAttribute(
  key: string,
  value: string | number | boolean
): Effect.Effect<void, never, SpanContext> {
  return Effect.gen(function* () {
    const { span } = yield* SpanContext
    span.setAttribute(key, value)
  })
}

/**
 * Add an event to the current span
 */
export function addSpanEvent(
  name: string,
  attributes?: Record<string, string | number | boolean>
): Effect.Effect<void, never, SpanContext> {
  return Effect.gen(function* () {
    const { span } = yield* SpanContext
    span.addEvent(name, attributes)
  })
}

// ============================================================
// Promise-based Helpers (for non-Effect code)
// ============================================================

/**
 * Run a function within a traced span (Promise-based)
 *
 * For use in non-Effect code paths like Hono handlers.
 *
 * @example
 * ```ts
 * const result = await runWithSpan(
 *   { name: 'handleRequest', component: 'hub' },
 *   async (ctx) => {
 *     ctx.addAttribute('path', '/api/test')
 *     return fetchData()
 *   }
 * )
 * ```
 */
export interface SpanHandle {
  /** Add an attribute to this span */
  addAttribute(key: string, value: string | number | boolean): void
  /** Add an event to this span */
  addEvent(name: string, attributes?: Record<string, string | number | boolean>): void
  /** Get trace context for propagation */
  getTraceContext(): TraceContext
}

export async function runWithSpan<T>(
  options: SpanOptions,
  fn: (handle: SpanHandle) => Promise<T>
): Promise<T> {
  const { name, component = 'remy', attributes = {}, parentContext } = options
  const spanName = `${component}.${name}`
  const tracer = getTracer(component)

  // Create parent context if provided
  let parentOtelContext: otelApi.Context | undefined
  if (parentContext) {
    const spanContext: otelApi.SpanContext = {
      traceId: parentContext.traceId,
      spanId: parentContext.spanId,
      traceFlags: parentContext.traceFlags,
      isRemote: true,
    }
    parentOtelContext = otelApi.trace.setSpanContext(otelApi.context.active(), spanContext)
  }

  // Start span
  const span = tracer.startSpan(spanName, { attributes }, parentOtelContext)
  const otelSpanContext = span.spanContext()

  const traceContext: TraceContext = {
    traceId: otelSpanContext.traceId,
    spanId: otelSpanContext.spanId,
    traceFlags: otelSpanContext.traceFlags,
  }

  const handle: SpanHandle = {
    addAttribute(key, value) {
      span.setAttribute(key, value)
    },
    addEvent(name, attrs) {
      span.addEvent(name, attrs)
    },
    getTraceContext() {
      return traceContext
    },
  }

  try {
    const result = await fn(handle)
    span.setStatus({ code: otelApi.SpanStatusCode.OK })
    return result
  } catch (error) {
    span.setStatus({
      code: otelApi.SpanStatusCode.ERROR,
      message: error instanceof Error ? error.message : String(error),
    })
    span.recordException(error instanceof Error ? error : new Error(String(error)))
    throw error
  } finally {
    span.end()
  }
}
