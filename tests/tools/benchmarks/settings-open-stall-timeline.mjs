#!/usr/bin/env node
// Timeline of main-thread stalls after opening Settings, with the store keys that changed during each stall.
// node tests/tools/benchmarks/settings-open-stall-timeline.mjs --port 9477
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
const run = () =>
  page.evaluate(async () => {
    const store = window.__store
    const t0 = performance.now()
    const changes = []
    const unsubscribe = store.subscribe((state, previous) => {
      const keys = Object.keys(state).filter((key) => state[key] !== previous[key])
      changes.push({ at: +(performance.now() - t0).toFixed(1), keys })
    })
    const stalls = []
    let previous = t0
    let shellMs = null
    let bodyMs = null
    const check = () => {
      const now = performance.now() - t0
      // Settings is pre-rendered hidden, so presence is not enough: the node must be displayed.
      const shown = (selector) => document.querySelector(selector)?.checkVisibility() === true
      if (shellMs === null && shown('[data-settings-section="general"]')) {
        shellMs = +now.toFixed(1)
      }
      if (bodyMs === null && shown('[data-settings-section="general"] button')) {
        bodyMs = +now.toFixed(1)
      }
    }
    const mutations = new MutationObserver(check)
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true })
    const prerendered = Boolean(document.querySelector('[data-settings-section="general"] button'))
    store.getState().openSettingsPage()
    await new Promise((resolve) => {
      const channel = new MessageChannel()
      channel.port1.onmessage = () => {
        const now = performance.now()
        if (now - previous > 8) {
          stalls.push({ start: +(previous - t0).toFixed(1), ms: +(now - previous).toFixed(1) })
        }
        previous = now
        if (now - t0 > 2500) {
          resolve()
        } else {
          channel.port2.postMessage(0)
        }
      }
      channel.port2.postMessage(0)
    })
    unsubscribe()
    mutations.disconnect()
    store.getState().closeSettingsPage()
    await new Promise((resolve) => setTimeout(resolve, 1500))
    return { stalls, changes, shellMs, bodyMs, prerendered }
  })
await run()
for (let i = 0; i < 3; i += 1) {
  const { stalls, changes, shellMs, bodyMs, prerendered } = await run()
  console.log(
    `prerendered ${prerendered}, shell ${shellMs}ms, pane body ${bodyMs}ms, blocked ${stalls
      .filter((x) => x.start < 400)
      .reduce((sum, x) => sum + x.ms, 0)
      .toFixed(0)}ms, longest ${Math.max(...stalls.map((x) => x.ms))}ms`
  )
  console.log(`\nrun ${i + 1}: stalls`, JSON.stringify(stalls))
  console.log('store changes', JSON.stringify(changes))
}
await browser.close()
