/** Charts in the format as it was before panel grids, log axes and the other layers of 2026. Their artwork must not
 * change. `node scripts/snapshot-specs.mjs` prints the digests that test/snapshots.json holds. All data are made up. */
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { charts } from './fixtures.mjs'

const wave = (n, by = 0) => Array.from({ length: n }, (_, i) => [i * 0.5, 4 + by + 3 * Math.sin(i / 3 + by) + ((i * 7919) % 13) / 9])
const xy = (view, series, options = {}) => ({
  kind: 'xy', version: 1, series,
  options: { view, width: 900, height: 480, legend: 'bottom', xLabel: 'Method A (µg m^{-3})', yLabel: 'Method B (µg m^{-3})', ...options },
})
const two = [{ name: 'Site one', points: wave(24) }, { name: 'Site *{two}', points: wave(24, 1.5), color: '#333333' }]
const errors = two.map((s) => ({ ...s, yErrors: s.points.map((_, i) => (i % 5 ? 0.4 : [0.2, 0.7])), xErrors: s.points.map((_, i) => (i % 3 ? 0.1 : null)), marker: 'square', open: true }))
const sized = (method, more) => ({ ...two[0], xErrors: two[0].points.map(() => 0.2), yErrors: two[0].points.map((_, i) => 0.3 + i / 100), fit: { method, ...more } })
const bars = (options, more = {}) => xy('bar', [
  { name: 'Burned', points: [[0, 4], [1, 7], [2, -2]], ...more }, { name: 'Unburned', points: [[0, 3], [1, 5], [2, 4]] },
], { categories: ['Dry season', 'Long rains', 'Short rains'], ...options })
export const old = {
  ...charts,
  line: xy('line', two, { maxGap: 0.6, grid: true, annotations: [{ axis: 'y', value: 6, label: 'Limit' }, { axis: 'x', value: 4, label: 'Change' }] }),
  scatter: xy('scatter', two, { xMin: 0, yMin: 0, title: 'A title' }),
  steps: xy('line', two, { xStep: 2, yTicks: [{ value: 2, label: 'low' }, { value: 8, label: 'high' }] }),
  marked: xy('line', errors, { legend: 'right' }),
  errors: xy('scatter', errors),
  ols: xy('scatter', [sized('ols', { band: true })]),
  deming: xy('scatter', [sized('deming', { lambda: 2.5, box: 'inside-bottom-right' }), { ...two[1], fit: { method: 'origin', show: ['equation', 'n'] } }]),
  york: xy('scatter', [sized('york', { box: false })], { legend: 'none' }),
  grouped: bars({ dataLabels: true }, { yErrors: [0.5, null, [1, 0.2]] }),
  stacked: bars({ stacked: true, horizontal: true }),
  bins: {
    kind: 'distribution', version: 1, options: { width: 900, height: 480, legend: 'right', view: 'cumulative', percent: true, xMin: 1, xMax: 1000, xLabel: 'Size (nm)', yLabel: 'Share (%)' },
    series: [{ name: 'A', edges: [1, 10, 100, 1000], values: [25, 60, 15] }],
  },
}
const line = { slope: 1, label: '1:1', dash: '4 3' }
const page = { preset: 'journal', widthMm: 83 }
export const settings = {
  none: undefined,
  journal: { preset: 'journal' },
  screen: { widthMm: 120, minorTicks: true, panelLabel: '(a)', ticks: 'out' },
  shaped: { ...page, aspect: { mode: 'panel', ratio: 1.4 }, grid: 'major', legend: 'top', orientation: 'vertical', showTitle: true },
  cross: { ...page, aspect: { mode: 'equal' }, referenceLines: [line, { slope: 0.5, intercept: 1 }], minorTicks: true, panelLabel: 'a' },
  tall: { ...page, widthMm: 120, heightMm: 90, legend: 'none', referenceLines: [line], frame: 'axes', fontSizePt: 7 },
}
const continuous = (spec) => spec.kind === 'panels' || (spec.kind === 'xy' && spec.options.view !== 'bar')
export function* snapshots() {
  for (const [name, spec] of Object.entries(old))
    for (const [style, publication] of Object.entries(settings))
      if (continuous(spec) || !publication?.referenceLines) yield [name + ' ' + style, publication ? { ...spec, publication } : spec]
}
/** The artwork, or the reason it is refused. */
export const digest = (render, spec) => {
  let out
  try {
    out = render(spec)
  } catch (error) {
    out = String(error)
  }
  return createHash('sha256').update(out).digest('hex').slice(0, 24)
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { renderChartSvg } = await import('../dist/report.js')
  console.log(JSON.stringify(Object.fromEntries([...snapshots()].map(([name, spec]) => [name, digest(renderChartSvg, spec)])), null, 1))
}
