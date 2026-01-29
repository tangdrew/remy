/**
 * Browser plugin types
 */

export interface NavigateArgs {
  url: string
  waitUntil?: 'load' | 'domcontentloaded' | 'networkidle'
}

export interface ScreenshotArgs {
  selector?: string
  fullPage?: boolean
  withLabels?: boolean
}

export interface ExtractArgs {
  selector?: string
  format?: 'text' | 'markdown'
}

export interface ExecuteArgs {
  code: string
}
