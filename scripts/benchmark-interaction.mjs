import assert from 'node:assert/strict'
import { envelope } from '../dist/interactive/preview.js'
import { linePath } from '../dist/react/LiveMarks.js'
import { rangeIndices } from '../dist/interactive/geometry.js'
import { scatterIndex } from '../dist/interactive/scatterIndex.js'
function median(fn) {
  const timings = []
  for (let i = 0; i < 11; i++) {
    const start = performance.now()
    fn()
    if (i > 1) timings.push(performance.now() - start)
  }
  return +timings.sort((a, b) => a - b)[4].toFixed(3)
}
for (const count of [1000, 10000, 100000]) {
  const points = Array.from({ length: count }, (_, i) => ({ x: (i * 880) / count, y: 150 + 100 * Math.sin(i / 41) }))
  const xs = points.map((p) => p.x)
  const index = scatterIndex([{ points, color: 'blue' }], [0, 880, 0, 300], 880, 300)
  const reduced = envelope(points, 880)
  assert.equal(reduced.at(-1), points.at(-1))
  console.log(
    JSON.stringify({
      count,
      screenPoints: reduced.length,
      fullPathMs: median(() => linePath(points)),
      screenPathMs: median(() => linePath(envelope(points, 880))),
      windows1000Ms: median(() => {
        for (let i = 0; i < 1000; i++) rangeIndices(xs, [i / 2, 550 + i / 4])
      }),
      lookups1000Ms: median(() => {
        for (let i = 0; i < 1000; i++) index.find(i % 880, i % 300, 12)
      }),
    }),
  )
}
