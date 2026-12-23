import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { printPages } from '../dist/print.js'
import { renderChartSvg } from '../dist/report.js'
import { charts } from '../scripts/fixtures.mjs'
const baselines = JSON.parse(readFileSync(new URL('./artwork.json', import.meta.url), 'utf8'))
for (const [name, chart] of Object.entries(charts))
  test('SVG and print geometry • ' + name, () => {
    const pages = printPages(chart)
    assert.deepEqual(
      [renderChartSvg(chart), ...pages.map((p) => p.svg)].map((s) => createHash('sha256').update(s).digest('hex')),
      baselines[name],
    )
    if (name === 'panels') {
      assert.match(pages[0].svg, /<polygon/)
      assert.doesNotMatch(pages[1].svg, /<polyline|<polygon/)
      assert.equal(pages[1].svg.match(/<circle/g).length, 4) // three observations and the key's own dot
    }
  })
