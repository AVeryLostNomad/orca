#!/usr/bin/env node
// Style/layout/paint events of one Settings open, with element counts and invalidation reasons.
// node tests/tools/benchmarks/settings-open-style-trace.mjs --port 9477
import { chromium } from '@stablyai/playwright-test'

const portIndex = process.argv.indexOf('--port')
const port = portIndex === -1 ? 9477 : Number(process.argv[portIndex + 1])
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
let page = null
for (const candidate of browser.contexts().flatMap((context) => context.pages())) {
  if (await candidate.evaluate(() => Boolean(window.__store)).catch(() => false)) {
    page = candidate
    break
  }
}
await page.evaluate(() => window.__store.getState().closeSettingsPage())
await page.waitForTimeout(1500)
const totalElements = await page.evaluate(() => document.querySelectorAll('*').length)
await browser.startTracing(page, {
  categories: [
    'devtools.timeline',
    'blink',
    'disabled-by-default-devtools.timeline.invalidationTracking'
  ]
})
await page.evaluate(async () => {
  performance.mark('settings-open-start')
  window.__store.getState().openSettingsPage()
  const start = performance.now()
  await new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () =>
      performance.now() - start > 450 ? resolve() : channel.port2.postMessage(0)
    channel.port2.postMessage(0)
  })
})
const buffer = await browser.stopTracing()
const settingsElements = await page.evaluate(
  () => document.querySelectorAll('.settings-view-shell *').length
)
await page.evaluate(() => window.__store.getState().closeSettingsPage())
const events = JSON.parse(buffer.toString()).traceEvents
const mark = events.find((event) => event.name === 'settings-open-start')
const origin = mark?.ts ?? Math.min(...events.filter((e) => e.ts).map((e) => e.ts))
console.log(
  `document elements before open: ${totalElements}, settings elements: ${settingsElements}`
)
const names = new Set(['UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Layerize', 'Commit'])
for (const event of events) {
  if (event.ph !== 'X' || !names.has(event.name) || event.ts < origin || event.dur < 500) {
    continue
  }
  const count = event.args?.elementCount ?? event.args?.beginData?.dirtyObjects ?? ''
  console.log(
    `${((event.ts - origin) / 1000).toFixed(1).padStart(7)}ms  ${event.name.padEnd(17)} ${(event.dur / 1000).toFixed(1).padStart(6)}ms  ${count}`
  )
}
const reasons = new Map()
for (const event of events) {
  if (event.ts < origin) {
    continue
  }
  if (
    event.name === 'StyleRecalcInvalidationTracking' ||
    event.name === 'ScheduleStyleInvalidationTracking'
  ) {
    const data = event.args?.data ?? {}
    const key =
      `${event.name}: ${data.reason ?? data.invalidationSet ?? ''} ${data.extraData ?? data.changedAttribute ?? data.changedClass ?? ''} <${data.nodeName ?? ''}>`.slice(
        0,
        150
      )
    reasons.set(key, (reasons.get(key) ?? 0) + 1)
  }
}
console.log('\ninvalidation reasons (count)')
for (const [key, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
  console.log(`${String(count).padStart(6)}  ${key}`)
}
await browser.close()
