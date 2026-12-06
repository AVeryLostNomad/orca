#!/usr/bin/env node
// CPU profile of one Settings open: top functions by self time and by inclusive time.
// node tests/tools/benchmarks/settings-open-cpu-profile.mjs --port 9477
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
const cdp = await page.context().newCDPSession(page)
await cdp.send('Profiler.enable')
await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
await page.evaluate(() => window.__store.getState().closeSettingsPage())
await page.waitForTimeout(2500)
await cdp.send('Profiler.start')
await page.evaluate(async () => {
  window.__store.getState().openSettingsPage()
  const start = performance.now()
  await new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () =>
      performance.now() - start > 450 ? resolve() : channel.port2.postMessage(0)
    channel.port2.postMessage(0)
  })
})
const { profile } = await cdp.send('Profiler.stop')
await page.evaluate(() => window.__store.getState().closeSettingsPage())

const byId = new Map(profile.nodes.map((node) => [node.id, node]))
const parent = new Map()
for (const node of profile.nodes) {
  for (const child of node.children ?? []) {
    parent.set(child, node.id)
  }
}
const self = new Map()
const inclusive = new Map()
const label = (node) =>
  `${node.callFrame.functionName || '(anonymous)'} ${node.callFrame.url.split('/').pop()?.split('?')[0] ?? ''}:${node.callFrame.lineNumber}`
profile.samples.forEach((id, index) => {
  const ms = (profile.timeDeltas[index] ?? 0) / 1000
  const node = byId.get(id)
  self.set(label(node), (self.get(label(node)) ?? 0) + ms)
  const seen = new Set()
  for (let cursor = id; cursor !== undefined; cursor = parent.get(cursor)) {
    const name = label(byId.get(cursor))
    if (!seen.has(name)) {
      seen.add(name)
      inclusive.set(name, (inclusive.get(name) ?? 0) + ms)
    }
  }
})
const top = (map, count) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([name, ms]) => `${ms.toFixed(1).padStart(7)}ms  ${name}`)
    .join('\n')
console.log(`SELF\n${top(self, 25)}`)
console.log(`\nINCLUSIVE\n${top(inclusive, 70)}`)
await browser.close()
