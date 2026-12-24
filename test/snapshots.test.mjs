import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { renderChartSvg } from '../dist/report.js'
import { digest, snapshots } from '../scripts/snapshot-specs.mjs'

const known = JSON.parse(readFileSync(new URL('./snapshots.json', import.meta.url), 'utf8'))
test('charts in the earlier format keep their artwork to the byte', () => {
  const now = Object.fromEntries([...snapshots()].map(([name, spec]) => [name, digest(renderChartSvg, spec)]))
  assert.deepEqual(now, known)
})
