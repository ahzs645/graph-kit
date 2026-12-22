import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openFigure } from '../dist/editor.js'
import { printPages, vectorPdf } from '../dist/print.js'
const meta = { version: 1, unit: 'm³', options: { title: 'Stand volume' } }
test('box pages repeat a common scale, count every row once and fit letter-size reports', () => {
  const boxes = Array.from({ length: 72 }, (_, i) => ({
    label: 'Stand ' + (i + 1),
    summary: { min: i, q1: i + 1, median: i + 2, q3: i + 3, max: i + 4, n: 4 },
  }))
  const f = { ...meta, kind: 'box', boxes }
  const pages = printPages(openFigure(JSON.stringify({ renderer: 'graph-kit', source: f })))
  assert.equal(pages.length, 6)
  for (const p of pages) {
    assert.match(p.svg, />80<\/text>/)
    assert.equal((p.svg.match(/>Stand \d+</g) ?? []).length, 12)
    assert.ok(
      Math.min(512 / p.width, 365 / p.height) *
        Math.min(...[...p.svg.matchAll(/font-size="(\d+)"/g)].map((m) => Number(m[1]))) >=
        8,
    )
  }
  assert.throws(() => openFigure(JSON.stringify({ renderer: 'custom', source: f })))
})
test('matrix pagination includes missing cells, shares shading and repeats labels', () => {
  const rows = Array.from({ length: 13 }, (_, i) => 'Row ' + i)
  const f = {
    ...meta,
    kind: 'matrix',
    rows,
    columns: rows,
    cells: rows.map((_, i) => rows.map((_, j) => (i === 12 && j === 12 ? null : i + j))),
  }
  const pages = printPages(f)
  assert.equal(pages.length, 4)
  assert.match(pages[3].svg, />—</)
  assert.match(pages[3].svg, />Row 12</)
  assert.equal(
    pages
      .map((p) => p.svg)
      .join('')
      .match(/fill="#025452"/g).length,
    168,
  )
})
test('PDF writer preserves page order and aspect ratio', async () => {
  const events = []
  const pages = [
    { width: 100, height: 50, svg: 'a' },
    { width: 20, height: 80, svg: 'b' },
  ]
  const out = await vectorPdf(
    pages,
    (l) => [l],
    (d, l) => d.push(l),
    async (d, s, b) => events.push([s, b.width / b.height]),
    (d) => d,
  )
  assert.deepEqual(out, [true, false])
  assert.deepEqual(events, [
    ['a', 2],
    ['b', 0.25],
  ])
})
