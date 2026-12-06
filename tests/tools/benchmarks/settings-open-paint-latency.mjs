#!/usr/bin/env node
// Measure Settings open and per-pane switch latency (action → DOM → next frame, frame gaps, long tasks),
// plus a CPU profile of one open attributed to source files. Attach to an isolated dev app via CDP:
// ORCA_BACKGROUND_LAUNCH=1 REMOTE_DEBUGGING_PORT=9477 pnpm dev
// node tests/tools/benchmarks/settings-open-paint-latency.mjs --port 9477

import { writeFileSync } from 'node:fs'
import { chromium } from '@stablyai/playwright-test'

const argv = process.argv.slice(2)
const flag = (name, fallback) => {
  const index = argv.indexOf(name)
  return index === -1 ? fallback : argv[index + 1]
}
const port = Number(flag('--port', 9477))
const runs = Number(flag('--runs', 8))
const out = flag('--out', null)

const PANES = [
  'general',
  'agents',
  'accounts',
  'integrations',
  'git',
  'tasks',
  'terminal',
  'quick-commands',
  'browser',
  'appearance',
  'editor',
  'chat',
  'input',
  'notifications',
  'shortcuts',
  'command-bar',
  'stats',
  'privacy',
  'advanced',
  'experimental'
]

function summarize(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (sorted.length === 0) {
    return null
  }
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.round((sorted.length - 1) * q))]
  return {
    n: sorted.length,
    min: +sorted[0].toFixed(1),
    p50: +at(0.5).toFixed(1),
    max: +sorted.at(-1).toFixed(1)
  }
}

// Runs in the page: perform an action, then watch frames until the target selector exists and frames go quiet.
const MEASURE_SOURCE = `async ({ kind, pane, selector, windowMs }) => {
  const store = window.__store
  const longTasks = []
  let observer = null
  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longTasks.push(entry)
    })
    observer.observe({ entryTypes: ['longtask'] })
  } catch {}
  const t0 = performance.now()
  if (kind === 'open') {
    store.getState().openSettingsPage()
  } else if (kind === 'close') {
    store.getState().closeSettingsPage()
  } else {
    store.getState().openSettingsTarget({ pane, repoId: null })
  }
  const syncMs = performance.now() - t0
  const present = () => (selector ? Boolean(document.querySelector(selector)) : true)
  let domMs = present() ? syncMs : null
  const mutations = new MutationObserver(() => {
    if (domMs === null && present()) domMs = performance.now() - t0
  })
  mutations.observe(document.body, { childList: true, subtree: true })
  // Why: background windows throttle rAF and timers to 1Hz; MessageChannel pings are not throttled.
  let previous = t0
  let maxGapMs = 0
  let settledMs = 0
  let blockedMs = 0
  let frames = 0
  await new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      const now = performance.now()
      frames += 1
      const gap = now - previous
      previous = now
      if (gap > maxGapMs) maxGapMs = gap
      if (gap > 16) {
        settledMs = now - t0
        blockedMs += gap
      }
      if (domMs === null && present()) domMs = now - t0
      if (now - t0 >= windowMs) resolve()
      else channel.port2.postMessage(0)
    }
    channel.port2.postMessage(0)
  })
  mutations.disconnect()
  const paintMs = null
  observer?.disconnect()
  const tasks = longTasks.filter((entry) => entry.startTime >= t0 - 1)
  return {
    syncMs,
    domMs,
    paintMs,
    maxGapMs,
    settledMs,
    blockedMs,
    frames,
    longTaskMs: tasks.reduce((sum, entry) => sum + entry.duration, 0),
    longTaskCount: tasks.length,
    rows: selector ? document.querySelectorAll(selector + ' *').length : 0
  }
}`

/** Inclusive time per component/hook name; recursion counts once per stack. */
function aggregateInclusive(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]))
  const self = new Map()
  const deltas = profile.timeDeltas ?? []
  profile.samples.forEach((nodeId, index) => {
    self.set(nodeId, (self.get(nodeId) ?? 0) + (deltas[index] ?? 0))
  })
  const inclusive = new Map()
  const totalOf = (node) => {
    let total = self.get(node.id) ?? 0
    for (const childId of node.children ?? []) {
      total += totalOf(nodes.get(childId))
    }
    inclusive.set(node.id, total)
    return total
  }
  const root = profile.nodes[0]
  totalOf(root)
  const byName = new Map()
  const walk = (node, onPath) => {
    const name = node.callFrame.functionName
    const isPiece = /^[A-Z]/.test(name) || /^use[A-Z]/.test(name)
    const counted = isPiece && !onPath.has(name)
    if (counted) {
      byName.set(name, (byName.get(name) ?? 0) + inclusive.get(node.id))
      onPath.add(name)
    }
    for (const childId of node.children ?? []) {
      walk(nodes.get(childId), onPath)
    }
    if (counted) {
      onPath.delete(name)
    }
  }
  walk(root, new Set())
  return [...byName.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 70)
    .map(([name, micros]) => ({ name, ms: +(micros / 1000).toFixed(1) }))
}

function aggregateProfile(profile) {
  const byFile = new Map()
  const byFunction = new Map()
  const selfMicros = new Map()
  const deltas = profile.timeDeltas ?? []
  profile.samples.forEach((nodeId, index) => {
    selfMicros.set(nodeId, (selfMicros.get(nodeId) ?? 0) + (deltas[index] ?? 0))
  })
  let total = 0
  for (const node of profile.nodes) {
    const micros = selfMicros.get(node.id) ?? 0
    const { functionName, url, lineNumber } = node.callFrame
    if (functionName === '(idle)' || functionName === '(program)' || micros === 0) {
      continue
    }
    total += micros
    const file =
      url
        .replace(/^.*\/src\/renderer\/src\//, '')
        .replace(/^.*\/node_modules\/\.vite\/deps\//, 'dep:')
        .replace(/\?.*$/, '') || '(native)'
    byFile.set(file, (byFile.get(file) ?? 0) + micros)
    const key = `${functionName || '(anonymous)'} @ ${file}:${lineNumber + 1}`
    byFunction.set(key, (byFunction.get(key) ?? 0) + micros)
  }
  const top = (map, count) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([name, micros]) => ({ name, ms: +(micros / 1000).toFixed(1) }))
  return {
    totalMs: +(total / 1000).toFixed(1),
    files: top(byFile, 30),
    functions: top(byFunction, 30)
  }
}

const TRACE_PHASES = [
  'UpdateLayoutTree',
  'Layout',
  'PrePaint',
  'Paint',
  'Layerize',
  'FunctionCall',
  'EvaluateScript',
  'EventDispatch',
  'TimerFire',
  'FireAnimationFrame',
  'RunMicrotasks',
  'MajorGC',
  'MinorGC',
  'ParseAuthorStyleSheet',
  'HitTest',
  'IntersectionObserverController::computeIntersections'
]

function aggregateTrace(events) {
  const complete = events.filter((event) => event.ph === 'X' && TRACE_PHASES.includes(event.name))
  // Guests and helper renderers share the trace; keep the process that did the most style work.
  const stylePerPid = new Map()
  for (const event of complete) {
    if (event.name === 'UpdateLayoutTree') {
      stylePerPid.set(event.pid, (stylePerPid.get(event.pid) ?? 0) + event.dur)
    }
  }
  const pid = [...stylePerPid.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const phases = {}
  const biggest = []
  for (const event of complete) {
    if (event.pid !== pid) {
      continue
    }
    const row = (phases[event.name] ??= { ms: 0, count: 0, maxMs: 0 })
    row.ms += event.dur / 1000
    row.count += 1
    row.maxMs = Math.max(row.maxMs, event.dur / 1000)
    if (event.dur > 8000 && (event.name === 'UpdateLayoutTree' || event.name === 'Layout')) {
      biggest.push({
        name: event.name,
        ms: +(event.dur / 1000).toFixed(1),
        elementCount: event.args?.elementCount ?? event.args?.beginData?.dirtyObjects ?? null,
        totalObjects: event.args?.beginData?.totalObjects ?? null
      })
    }
  }
  for (const row of Object.values(phases)) {
    row.ms = +row.ms.toFixed(1)
    row.maxMs = +row.maxMs.toFixed(1)
  }
  return { phases, biggest }
}

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
let page = null
for (const candidate of browser.contexts().flatMap((context) => context.pages())) {
  const hasStore = await candidate
    .evaluate(() => Boolean(window.__store?.getState?.().openSettingsPage))
    .catch(() => false)
  if (hasStore) {
    page = candidate
    break
  }
}
if (!page) {
  console.error('No Orca renderer exposing window.__store found on that port.')
  process.exit(2)
}

const measure = (params) => page.evaluate(`(${MEASURE_SOURCE})(${JSON.stringify(params)})`)
const section = (id) => `[data-settings-section="${id}"]`

// Warm the lazy chunk and caches so runs measure steady-state opens.
await measure({ kind: 'open', selector: section('general'), windowMs: 3000 })
await measure({ kind: 'close', selector: null, windowMs: 600 })

const opens = []
for (let run = 0; run < runs; run += 1) {
  opens.push(await measure({ kind: 'open', selector: section('general'), windowMs: 1500 }))
  await measure({ kind: 'close', selector: null, windowMs: 500 })
}

// One traced open: split main-thread time into style, layout, paint and script.
await measure({ kind: 'close', selector: null, windowMs: 400 })
await browser.startTracing(page, {
  categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline']
})
const tracedOpen = await measure({ kind: 'open', selector: section('general'), windowMs: 1200 })
const traceEvents = JSON.parse((await browser.stopTracing()).toString()).traceEvents ?? []
const trace = aggregateTrace(traceEvents)
await measure({ kind: 'close', selector: null, windowMs: 400 })

const session = await page.context().newCDPSession(page)
await session.send('Profiler.enable')
await session.send('Profiler.setSamplingInterval', { interval: 100 })
await session.send('Profiler.start')
// Why: no in-page pinger here, so the profile contains only the app's own work.
await page.evaluate(() => window.__store.getState().openSettingsPage())
await page.waitForTimeout(1200)
const profiledOpen = null
const { profile } = await session.send('Profiler.stop')
const cpu = aggregateProfile(profile)
const components = aggregateInclusive(profile)

// Settings stays open: measure switching to each pane (every switch mounts that pane fresh).
const panes = {}
for (const pane of PANES) {
  const samples = []
  for (let run = 0; run < 3; run += 1) {
    const sample = await measure({ kind: 'pane', pane, selector: section(pane), windowMs: 900 })
    samples.push(sample)
    const other = pane === 'general' ? 'privacy' : 'general'
    await measure({ kind: 'pane', pane: other, selector: section(other), windowMs: 400 })
  }
  panes[pane] = samples
}
await measure({ kind: 'close', selector: null, windowMs: 300 })

const field = (samples, key) => summarize(samples.map((sample) => sample[key] ?? Number.NaN))
const report = {
  open: {
    syncMs: field(opens, 'syncMs'),
    domMs: field(opens, 'domMs'),
    paintMs: field(opens, 'paintMs'),
    settledMs: field(opens, 'settledMs'),
    maxGapMs: field(opens, 'maxGapMs'),
    blockedMs: field(opens, 'blockedMs'),
    longTaskMs: field(opens, 'longTaskMs')
  },
  tracedOpen,
  trace,
  profiledOpen,
  cpu,
  components,
  panes: Object.fromEntries(
    Object.entries(panes).map(([pane, samples]) => [
      pane,
      {
        mounted: samples.every((sample) => sample.domMs !== null),
        domMs: field(samples, 'domMs'),
        blockedMs: field(samples, 'blockedMs'),
        settledMs: field(samples, 'settledMs'),
        longTaskMs: field(samples, 'longTaskMs'),
        domNodes: samples.at(-1).rows
      }
    ])
  )
}

if (out) {
  writeFileSync(out, JSON.stringify(report, null, 2))
}
console.log('OPEN (ms)', JSON.stringify(report.open))
console.log('\nPANE SWITCH p50 (ms): pane | dom | paint | settled | longTask | nodes')
for (const [pane, row] of Object.entries(report.panes)) {
  console.log(
    `${pane.padEnd(16)} | ${row.mounted ? row.domMs?.p50 : 'n/a'} | ${row.paintMs?.p50} | ${row.settledMs?.p50} | ${row.longTaskMs?.p50} | ${row.domNodes}`
  )
}
console.log(`\nCPU self time during one open: ${cpu.totalMs}ms`)
console.log('Top files:')
for (const entry of cpu.files) {
  console.log(`  ${String(entry.ms).padStart(7)}  ${entry.name}`)
}
console.log('Top functions:')
for (const entry of cpu.functions) {
  console.log(`  ${String(entry.ms).padStart(7)}  ${entry.name}`)
}
await browser.close()
