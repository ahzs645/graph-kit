import { performance } from 'node:perf_hooks'
import { renderChartSvg } from '../dist/report.js'
import { printPages } from '../dist/print.js'
import { workload, charts } from './fixtures.mjs'
const runs = 20
const limits = process.env.GRAPH_KIT_BUDGET_MS === undefined ? Infinity : Number(process.env.GRAPH_KIT_BUDGET_MS)
if (!(limits > 0)) throw Error('Expected a positive millisecond limit')
for (const [name, chart] of Object.entries({
  ...charts,
  ...Object.fromEntries([80, 1000, 5000].map((n) => [3 * n + ' points', workload(n)])),
})) {
  const samples = []
  for (let i = -3; i < runs; i++) {
    const start = performance.now()
    renderChartSvg(chart)
    if (i >= 0) samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  const median = (samples[9] + samples[10]) / 2
  console.log(JSON.stringify({ name, median, p95: samples[18], pages: printPages(chart).length, runs }))
  if (median > limits) process.exitCode = 1
}
