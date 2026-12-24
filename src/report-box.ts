/** Box plots from readings, and what their parts mean. */
import type { Boxes, BoxSummary } from './analysis.js'
import { check, number } from './report-core.js'
import { boxStats, mean, quantileSorted } from './stats.js'

export const whiskerRules = ['tukey', 'range', 'p5-p95', 'p10-p90'] as const
/** Where whiskers end. tukey: the last readings within 1.5 interquartile ranges of the box. range: the least and the
 * greatest reading. The others are percentiles. */
export type Whiskers = (typeof whiskerRules)[number]
export const whiskerText: Record<Whiskers, string> = {
  tukey: 'whiskers reach the last readings within 1.5 interquartile ranges of the box',
  range: 'whiskers reach the lowest and highest readings',
  'p5-p95': 'whiskers reach the 5th and 95th percentiles',
  'p10-p90': 'whiskers reach the 10th and 90th percentiles',
}
/** Readings printed one by one past the whiskers of a box. */
export const outlierLimit = 500

/** Quartiles by linear interpolation, as numpy and R's type 7 have them, with whiskers, mean and what lies past them. */
export function summarizeBox(readings: readonly number[], whiskers: Whiskers = 'tukey'): BoxSummary | null {
  const values = readings.filter(Number.isFinite).sort((a, b) => a - b)
  const s = boxStats(values, { minN: 1 })
  if (!s) return null
  const { q1, median, q3, n } = s
  let { min, max } = s
  if (whiskers === 'range') [min, max] = [values[0], values[n - 1]]
  else if (whiskers !== 'tukey') {
    const share = whiskers === 'p5-p95' ? 0.05 : 0.1
    ;[min, max] = [quantileSorted(values, share), quantileSorted(values, 1 - share)]
  }
  // With few readings the last one inside the fences can lie within the box.
  min = Math.min(min, q1)
  max = Math.max(max, q3)
  const outliers = values.filter((v) => v < min || v > max)
  return { min, q1, median, q3, max, n, mean: mean(values), ...(outliers.length && outliers.length <= outlierLimit ? { outliers } : {}) }
}

/** A box plot of readings in named groups, each cut by a second name if it has one. */
export function boxFigure(groups: readonly { label: string; group?: string; values: readonly number[] }[], unit: string, { whiskers = 'tukey', title = '' }: { whiskers?: Whiskers; title?: string } = {}): Boxes {
  return {
    kind: 'box', version: 1, options: { title }, unit, whiskers,
    boxes: groups.map(({ label, group, values }) => ({ label, ...(group ? { group } : {}), summary: summarizeBox(values, whiskers) })),
    publication: { preset: 'journal', orientation: 'vertical' },
  }
}

/** Read rows of group and reading, or group, second group and reading, as a box plot. */
export function pasteBoxes(input: string, unit: string, whiskers: Whiskers = 'tukey'): Boxes {
  check(input.length <= 12_000_000, 'selection too large')
  const rows = input.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(l.includes('\t') ? '\t' : /[,;]/).map((c) => c.trim()))
  const reading = (cells: string[]) => (cells[cells.length - 1] === '' ? NaN : Number(cells[cells.length - 1]))
  if (rows.length && !Number.isFinite(reading(rows[0]))) rows.shift()
  check(rows.length, 'paste readings first')
  const found = new Map<string, { label: string; group?: string; values: number[] }>()
  for (const [i, cells] of rows.entries()) {
    check((cells.length === 2 || cells.length === 3) && cells.length === rows[0].length, `Row ${i + 1} needs a group and a reading, or two groups and a reading`)
    const value = reading(cells)
    // A blank or NA is no reading, but its group still counts.
    check(Number.isFinite(value) ? number(value) : /^(|na|nan|null|-)$/i.test(cells[cells.length - 1]), `Row ${i + 1} has no number in its last column`)
    const key = cells.slice(0, -1).join('\n')
    if (!found.has(key)) found.set(key, { label: cells[0], ...(cells.length === 3 ? { group: cells[1] } : {}), values: [] })
    if (Number.isFinite(value)) found.get(key)!.values.push(value)
  }
  return boxFigure([...found.values()], unit, { whiskers })
}

/** A sentence for the caption, which has to say what the parts of a box are. */
export function boxCaption(a: Boxes): string {
  const some = a.boxes.flatMap((b) => (b.summary ? [b.summary] : []))
  return ['Boxes span the quartiles and the line in each is the median', a.whiskers ? whiskerText[a.whiskers] : 'whiskers are not described in the figure',
    some.some((v) => v.outliers?.length) && 'circles are readings past the whiskers', some.some((v) => v.mean !== undefined) && 'diamonds are means', 'n is the number of readings'].filter(Boolean).join(', ') + '.'
}
