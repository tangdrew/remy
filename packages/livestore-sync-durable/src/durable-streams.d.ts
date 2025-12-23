/**
 * Type declarations for @durable-streams/client peer dependency
 */
declare module '@durable-streams/client' {
  export interface DurableStreamConfig {
    endpoint: string
    token: string
    streamId: string
    contentType?: string
  }

  export interface ReadResult {
    records: Array<{ data: string; offset: string }>
    hasMore?: boolean
  }

  export interface AppendResult {
    offset: string
  }

  export class DurableStream {
    constructor(config: DurableStreamConfig)
    append(data: string): Promise<AppendResult>
    read(options: { offset?: string; limit?: number }): Promise<ReadResult>
    stream(options: { offset?: string; live: 'sse' }): Promise<ReadableStream>
  }
}
