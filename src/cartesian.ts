import { bisectCenter, scaleLinear } from 'd3'
import { clipText, labelGutter, textWidth } from './fitLabel.js'

export interface CartesianSeries {
  id: string
  label: string
  color: string
  values: readonly (number | null | undefined)[]
  kind: 'line' | 'bar'
  /** An optional colour by source row, including missing positions. */
  colors?: readonly (string | undefined)[]
  dashed?: boolean
  curve?: 'linear' | 'monotone'
  strokeWidth?: number
  dotRadius?: number
  hidden?: boolean
}

export interface CartesianOptions {
  width: number
  height: number
  labels: readonly string[]
  series: readonly CartesianSeries[]
  /** Sorted physical coordinates for sampled lines. Omit for equally spaced categories. */
  x?: readonly number[]
  formatX?: (value: number) => string
  formatTick?: (value: number) => string
  horizontal?: boolean
  stacked?: boolean
  /** A requested extent always expands to include the observed values. */
  domain?: readonly [number, number]
  fitValues?: boolean
  padding?: number
  ticks?: readonly number[]
  categoryTicks?: readonly number[]
  integerTicks?: boolean
  angle?: number
  xTitle?: string
  barFraction?: number
}

export const finiteValue = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const display = (n: number) => String(+n.toPrecision(6))

/** The source index is the identity. Repeated labels and missing values never shift a mark. */
export function cartesianLayout(options: CartesianOptions) {
  const {
    labels,
    series,
    width,
    height,
    x,
    horizontal,
    stacked,
    domain,
    formatTick = display,
    formatX = display,
  } = options
  const count = labels.length
  const shown = series.filter((s) => !s.hidden)
  const bars = shown.filter((s) => s.kind === 'bar')
  if (new Set(series.map((s) => s.id)).size !== series.length) throw Error('Series ids must be unique.')
  if (series.some((s) => s.values.length !== count)) throw Error('Series length must match the category count.')
  if (horizontal && shown.some((s) => s.kind !== 'bar')) throw Error('Horizontal charts require bars.')
  if (
    x &&
    (bars.length || horizontal || x.length !== count || x.some((v, i) => !finiteValue(v) || (i > 0 && v < x[i - 1])))
  )
    throw Error('Sampled lines need ordered, finite x coordinates.')
  const fit = options.fitValues && !bars.length
  let low = domain?.[0] ?? (fit ? Infinity : 0)
  let high = domain?.[1] ?? (fit ? -Infinity : 0)
  if (domain && (!domain.every(finiteValue) || low > high)) throw Error('Invalid value domain.')
  if (bars.length) {
    low = Math.min(low, 0)
    high = Math.max(high, 0)
  }
  const positive = new Float64Array(count)
  const negative = new Float64Array(count)
  const columns = bars.map((s) =>
    s.values.map((v, i) => {
      if (!finiteValue(v)) return null
      const side = v < 0 ? negative : positive
      const start = stacked ? side[i] : 0
      const end = start + v
      side[i] = end
      low = Math.min(low, end)
      high = Math.max(high, end)
      return [start, end] as const
    }),
  )
  const lines = shown.filter((s) => s.kind === 'line')
  for (const s of lines)
    for (const v of s.values)
      if (finiteValue(v)) {
        low = Math.min(low, v)
        high = Math.max(high, v)
      }
  if (!Number.isFinite(low)) {
    low = 0
    high = 1
  }
  const pad = Math.max(0, options.padding ?? 0)
  low -= pad
  high += pad
  if (low === high) {
    if (fit) {
      const margin = Math.max(1, Math.abs(low) * 0.05)
      low -= margin
      high += margin
    } else high = low + 1
  }
  const angle = horizontal || x ? 0 : clamp(options.angle ?? 0, 0, 70)
  const bottom = height - 25 - (angle ? 38 : 0) - (options.xTitle ? 18 : 0)
  const top = 10
  const nticks = Math.max(2, Math.floor((horizontal ? width * 0.6 : bottom - top) / (horizontal ? 60 : 40)))
  const scale = scaleLinear().domain([low, high])
  if (!domain && !fit) scale.nice(nticks)
  const valueTicks = (options.ticks ?? scale.ticks(nticks)).filter(
    (v) =>
      finiteValue(v) &&
      v >= scale.domain()[0] &&
      v <= scale.domain()[1] &&
      (!options.integerTicks || Number.isInteger(v)),
  )
  const tickLabels = valueTicks.map(formatTick)
  const left = horizontal
    ? Math.min(140, width * 0.42)
    : labelGutter(tickLabels, { pad: 10, min: 28, max: Math.max(28, width * 0.32) })
  const right = width - (horizontal ? Math.min(width / 5, labelGutter(tickLabels, { min: 15 }) / 2 + 4) : 10)
  scale.range(horizontal ? [left, right] : [bottom, top])
  const start = horizontal ? top : left
  const span = Math.max(1, horizontal ? bottom - top : right - left)
  const step = span / Math.max(1, count)
  const sampleScale =
    x && count
      ? scaleLinear()
          .domain([x[0], x[count - 1]])
          .range([left, right])
      : null
  const at = (i: number) => (sampleScale && x ? sampleScale(x[i]) : start + (i + 0.5) * step)
  const nearest = (position: number) =>
    count === 0
      ? -1
      : sampleScale && x
        ? bisectCenter(x, sampleScale.invert(position))
        : clamp(Math.floor((position - start) / step), 0, count - 1)
  const widthPerGroup = step * clamp(options.barFraction ?? 0.78, 0.05, 1)
  const slot = widthPerGroup / (stacked ? 1 : Math.max(1, bars.length))
  const rects = columns.flatMap((group, j) =>
    group.flatMap((d, i) => {
      if (!d || d[0] === d[1]) return []
      const origin = at(i) - widthPerGroup / 2 + (stacked ? 0 : j * slot)
      const base = scale(d[0]),
        length = scale(d[1]) - base
      const breadth = slot * (stacked || bars.length === 1 ? 1 : 0.94)
      return [
        {
          index: i,
          series: bars[j],
          ...(horizontal
            ? { x: base, y: origin, width: length, height: breadth }
            : { x: origin, y: base, width: breadth, height: length }),
        },
      ]
    }),
  )
  const paths = lines.map((s) => ({
    series: s,
    points: s.values.map((v, i) => ({ x: at(i), y: finiteValue(v) ? scale(v) : null })),
  }))
  // Thin by measured label width, keeping the true mark and full readout for every row.
  let edge = -6
  const labelsAt: { pos: number; text: string }[] = []
  const addLabel = (anchor: number, label: string) => {
    const limit = angle ? Math.min(anchor - 3, 80, 45 / Math.sin((angle * Math.PI) / 180)) : span
    const text = clipText(label, limit)
    const w = textWidth(text, 11)
    const projected = angle ? w * Math.cos((angle * Math.PI) / 180) + 7 : w
    const pos = angle ? Math.max(projected + 2, anchor) : clamp(anchor, projected / 2 + 2, width - projected / 2 - 2)
    const from = angle ? pos - projected : pos - projected / 2
    if (from < edge + 6 || !text || labelsAt.at(-1)?.text === text) return
    labelsAt.push({ pos, text })
    edge = from + projected
  }
  if (sampleScale) {
    for (const v of sampleScale.ticks(Math.max(2, Math.floor(span / 68)))) addLabel(sampleScale(v), formatX(v))
  } else if (!horizontal) {
    const candidates = options.categoryTicks ?? labels.map((_, i) => i)
    for (const i of candidates) if (i >= 0 && i < count && at(i) >= edge + 5) addLabel(at(i), labels[i])
  }
  const ticks = valueTicks.map((v, i) => ({ value: v, pos: scale(v), label: tickLabels[i] }))
  return { left, right, top, bottom, step, angle, at, nearest, scale, ticks, labelsAt, shown, rects, paths }
}
