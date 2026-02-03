/**
 * Node.js bridge for Playwright CDP operations via Playwriter.
 *
 * Playwright's WebSocket transport is incompatible with Bun's runtime,
 * so we run Playwright in a persistent Node.js child process and
 * communicate via JSON-RPC over stdin/stdout.
 *
 * This bridge:
 * - Auto-starts the Playwriter CDP relay server if nothing is listening
 * - Uses PlaywrightExecutor from playwriter for code execution, which
 *   provides all sandbox globals (accessibilitySnapshot,
 *   screenshotWithAccessibilityLabels, waitForPageLoad, etc.)
 * - Keeps a raw page reference for navigate/screenshot/extract convenience tools
 *
 * Note: This process is spawned with cwd='/' so that playwriter's
 * screenshotWithAccessibilityLabels writes to /tmp/ instead of
 * creating a tmp folder in the project root.
 *
 * Protocol: newline-delimited JSON on stdin/stdout.
 * Request:  { id, method, params }
 * Response: { id, result } | { id, error }
 */

import { chromium } from 'playwright-core'
import { createInterface } from 'readline'
import { PlaywrightExecutor } from 'playwriter/dist/executor.js'
import { startPlayWriterCDPRelayServer } from 'playwriter/dist/cdp-relay.js'
import { getCdpUrl } from 'playwriter/dist/utils.js'

let browser = null
let page = null
let executor = null
let relayServer = null
let config = { host: '127.0.0.1', port: 19988, timeout: 30000 }

const logger = {
  log: (...args) => process.stderr.write(args.join(' ') + '\n'),
  error: (...args) => process.stderr.write(args.join(' ') + '\n'),
}

const rl = createInterface({ input: process.stdin })

rl.on('line', async (line) => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }

  const { id, method, params } = msg
  try {
    const result = await handleMethod(method, params)
    process.stdout.write(JSON.stringify({ id, result }) + '\n')
  } catch (err) {
    process.stdout.write(JSON.stringify({ id, error: err.message || String(err) }) + '\n')
  }
})

async function handleMethod(method, params) {
  switch (method) {
    case 'connect':
      return await connect(params)
    case 'isConnected':
      return { connected: browser !== null && browser.isConnected() }
    case 'navigate':
      return await navigate(params)
    case 'screenshot':
      return await screenshot(params)
    case 'extract':
      return await extract(params)
    case 'execute':
      return await execute(params)
    case 'close':
      return await close()
    default:
      throw new Error(`Unknown method: ${method}`)
  }
}

async function isRelayRunning(host, port) {
  try {
    const response = await fetch(`http://${host}:${port}/json/version`, {
      signal: AbortSignal.timeout(2000),
    })
    return response.ok
  } catch {
    return false
  }
}

async function connect({ host, port, timeout }) {
  config = { host: host || '127.0.0.1', port: port || 19988, timeout: timeout || 30000 }

  // Auto-start relay if not running
  if (!relayServer && !(await isRelayRunning(config.host, config.port))) {
    logger.log(`Starting Playwriter relay on ${config.host}:${config.port}...`)
    relayServer = await startPlayWriterCDPRelayServer({
      port: config.port,
      host: config.host,
      logger,
    })
    logger.log('Relay server started')
  }

  // Close existing connection
  if (browser) {
    await browser.close().catch(() => {})
    browser = null
    page = null
  }

  const wsUrl = getCdpUrl({ host: config.host, port: config.port })
  browser = await chromium.connectOverCDP(wsUrl, { timeout: config.timeout })

  const contexts = browser.contexts()
  if (contexts.length === 0) {
    await browser.close()
    browser = null
    throw new Error(
      'No browser tab is enabled. Click the Playwriter extension icon on the tab you want to control.',
    )
  }

  const pages = contexts[0].pages()
  if (pages.length === 0) {
    await browser.close()
    browser = null
    throw new Error(
      'No browser tab is enabled. Click the Playwriter extension icon on the tab you want to control.',
    )
  }

  page = pages[0]

  browser.on('disconnected', () => {
    browser = null
    page = null
    executor = null
  })

  // Create PlaywrightExecutor for the execute tool
  executor = new PlaywrightExecutor({
    cdpConfig: { host: config.host, port: config.port },
    logger,
  })

  return { url: page.url(), title: await page.title() }
}

async function navigate({ url, waitUntil, timeout }) {
  if (!page) throw new Error('Not connected')
  const response = await page.goto(url, {
    waitUntil: waitUntil || 'load',
    timeout: timeout || config.timeout,
  })
  return {
    url: page.url(),
    title: await page.title(),
    status: response ? response.status() : null,
  }
}

async function screenshot({ selector, fullPage, withLabels }) {
  if (!page) throw new Error('Not connected')

  const buffer = selector
    ? await page.locator(selector).screenshot({ scale: 'css' })
    : await page.screenshot({ fullPage: fullPage || false, scale: 'css' })

  const result = { image: buffer.toString('base64') }

  if (withLabels !== false) {
    try {
      const snapshot = await page.accessibility.snapshot({ interestingOnly: true })
      result.accessibility = snapshot
    } catch {
      // accessibility snapshot not available on all pages
    }
  }

  return result
}

async function extract({ selector, format }) {
  if (!page) throw new Error('Not connected')
  const sel = selector || 'body'

  if (format === 'text') {
    const text = await page.locator(sel).innerText()
    return { content: text, format: 'text' }
  }

  const html = await page.locator(sel).innerHTML()
  return { content: html, format: 'html' }
}

async function execute({ code, timeout }) {
  if (!executor) throw new Error('Not connected')
  const result = await executor.execute(code, timeout || config.timeout)
  return result
}

async function close() {
  if (browser) {
    await browser.close().catch(() => {})
    browser = null
    page = null
    executor = null
  }
  if (relayServer) {
    relayServer.close()
    relayServer = null
  }
  return {}
}

// Signal ready
process.stdout.write(JSON.stringify({ ready: true }) + '\n')
