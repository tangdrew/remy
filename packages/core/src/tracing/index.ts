/**
 * Remy Tracing Module
 *
 * Provides distributed tracing infrastructure using Effect.ts with OpenTelemetry backend.
 * Enables trace context propagation between hub and worker for end-to-end visibility.
 *
 * Design: Deep module
 * - Simple interface: withSpan(), propagateContext(), extractContext()
 * - Hides: OpenTelemetry setup, Effect layers, context propagation details
 *
 * Note: Uses a custom fetch-based OTLP exporter for Bun compatibility.
 * The standard @opentelemetry/exporter-trace-otlp-http uses Node.js http module
 * which has incompatibilities with Bun's event handling (see opentelemetry-js#5367).
 */

import * as otelApi from '@opentelemetry/api'
import { type ExportResult, ExportResultCode } from '@opentelemetry/core'
import { Resource } from '@opentelemetry/resources'
import {
  BatchSpanProcessor,
  BasicTracerProvider,
  ConsoleSpanExporter,
  InMemorySpanExporter,
  type ReadableSpan,
  SimpleSpanProcessor,
  type SpanExporter,
} from '@opentelemetry/sdk-trace-base'
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions'
import { Context, Effect } from 'effect'

// ============================================================
// Custom Fetch-based OTLP Exporter (Bun-compatible)
// ============================================================

/**
 * Custom OTLP trace exporter using fetch API.
 * Works with Bun, Node.js, and browsers.
 *
 * The standard @opentelemetry/exporter-trace-otlp-http uses Node.js http module
 * which has event handling incompatibilities with Bun (see opentelemetry-js#5367).
 */
class FetchOTLPExporter implements SpanExporter {
  private readonly url: string
  private readonly timeoutMs: number

  constructor(options: { url?: string; timeoutMs?: number } = {}) {
    this.url = options.url ?? 'http://localhost:4318/v1/traces'
    this.timeoutMs = options.timeoutMs ?? 10000
  }

  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
    this.sendSpans(spans)
      .then(() => resultCallback({ code: ExportResultCode.SUCCESS }))
      .catch((error) => {
        console.error('[tracing] Failed to export spans:', error.message)
        resultCallback({ code: ExportResultCode.FAILED, error })
      })
  }

  private async sendSpans(spans: ReadableSpan[]): Promise<void> {
    if (spans.length === 0) return

    // Convert spans to OTLP JSON format
    const payload = this.toOtlpJson(spans)

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })

      if (!response.ok) {
        throw new Error(`OTLP export failed: ${response.status} ${response.statusText}`)
      }
    } finally {
      clearTimeout(timeout)
    }
  }

  private toOtlpJson(spans: ReadableSpan[]): object {
    // Group spans by resource
    const resourceSpans = new Map<string, ReadableSpan[]>()

    for (const span of spans) {
      const resourceKey = JSON.stringify(span.resource.attributes)
      if (!resourceSpans.has(resourceKey)) {
        resourceSpans.set(resourceKey, [])
      }
      resourceSpans.get(resourceKey)!.push(span)
    }

    return {
      resourceSpans: Array.from(resourceSpans.entries()).map(([_, spans]) => ({
        resource: {
          attributes: this.toOtlpAttributes(spans[0].resource.attributes),
        },
        scopeSpans: [
          {
            scope: {
              name: spans[0].instrumentationLibrary.name,
              version: spans[0].instrumentationLibrary.version,
            },
            spans: spans.map((span) => this.spanToOtlp(span)),
          },
        ],
      })),
    }
  }

  private spanToOtlp(span: ReadableSpan): object {
    const ctx = span.spanContext()
    return {
      traceId: ctx.traceId,
      spanId: ctx.spanId,
      parentSpanId: span.parentSpanId,
      name: span.name,
      kind: span.kind + 1, // OTLP uses 1-indexed kind
      startTimeUnixNano: this.hrTimeToNanos(span.startTime),
      endTimeUnixNano: this.hrTimeToNanos(span.endTime),
      attributes: this.toOtlpAttributes(span.attributes),
      status: {
        code: span.status.code,
        message: span.status.message,
      },
      events: span.events.map((event) => ({
        name: event.name,
        timeUnixNano: this.hrTimeToNanos(event.time),
        attributes: this.toOtlpAttributes(event.attributes ?? {}),
      })),
    }
  }

  private toOtlpAttributes(attrs: Record<string, unknown>): object[] {
    return Object.entries(attrs).map(([key, value]) => ({
      key,
      value: this.toOtlpValue(value),
    }))
  }

  private toOtlpValue(value: unknown): object {
    if (typeof value === 'string') return { stringValue: value }
    if (typeof value === 'number') {
      return Number.isInteger(value) ? { intValue: value } : { doubleValue: value }
    }
    if (typeof value === 'boolean') return { boolValue: value }
    if (Array.isArray(value)) {
      return { arrayValue: { values: value.map((v) => this.toOtlpValue(v)) } }
    }
    return { stringValue: String(value) }
  }

  private hrTimeToNanos(hrTime: [number, number]): string {
    // hrTime is [seconds, nanoseconds]
    const nanos = BigInt(hrTime[0]) * BigInt(1e9) + BigInt(hrTime[1])
    return nanos.toString()
  }

  async shutdown(): Promise<void> {
    // No cleanup needed for fetch-based exporter
  }

  async forceFlush(): Promise<void> {
    // No buffering in this implementation
  }
}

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
      // Use custom fetch-based exporter for Bun compatibility
      const otlpExporter = new FetchOTLPExporter({
        url: otlpEndpoint ?? 'http://localhost:4318/v1/traces',
        timeoutMs: 10000,
      })
      // Use BatchSpanProcessor with shorter delay for faster export
      provider.addSpanProcessor(
        new BatchSpanProcessor(otlpExporter, {
          maxExportBatchSize: 100,
          scheduledDelayMillis: 500, // Export every 500ms
        })
      )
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
    memoryExporter = null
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
