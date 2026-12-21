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
  /** Equal-width bins span the domain edge to edge. Markers use the measured value, not a bin index. */
  histogram?: {
    domain: readonly [number, number]
    markers?: readonly { value: number; label: string; dashed?: boolean }[]
  }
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
  /** Shared minimum gutter keeps related charts aligned. */
  valueGutter?: number
  categoryGap?: number
  verticalGrid?: boolean
  /** Extra room above an automatic positive scale, as a fraction of the peak. */
  headroom?: number
}

export const finiteValue = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const display = (n: number) => String(+n.toPrecision(6))

/** A rounded step for four equal intervals. A finite automatic extent must contain its peak. */
function positiveScale(peak: number, fraction: number, integer: boolean) {
  const target = (peak * (1 + fraction)) / 4
  const power = 10 ** Math.floor(Math.log10(target))
  const step = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].map((n) => n * power).find((n) => n >= target)
  if (!step || !Number.isFinite(step * 4)) return
  const interval = integer ? Math.ceil(step) : step
  return [0, 1, 2, 3, 4].map((i) => Number((i * interval).toPrecision(12)))
}

/** Thin around regular intervals, reserving the last category before filling the interior. */
export function labelIndices(length: number, capacity: number) {
  if (length < 2 || capacity < 2) return length ? [0] : []
  if (length <= capacity) return Array.from({ length }, (_, i) => i)
  const stride = Math.ceil((length - 1) / (capacity - 1))
  const power = 10 ** Math.floor(Math.log10(stride))
  const choices = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((n) => Math.ceil(n * power)).filter((n) => n >= stride)
  const step = choices.find((n) => length % n === 0 && n <= stride * 1.35) ?? choices[0] ?? stride
  const result = [0]
  for (let i = step - 1; i < length - 1; i += step) if (i >= stride - 1 && length - 1 - i >= stride - 1) result.push(i)
  result.push(length - 1)
  return result
}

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
  const bins = options.histogram
  if (bins) {
    const [min, max] = bins.domain
    if (horizontal || x || series.length !== 1 || series[0].kind !== 'bar')
      throw Error('Histograms require one vertical bar series.')
    if (!finiteValue(min) || !finiteValue(max) || min >= max) throw Error('Invalid histogram domain.')
  }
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
  const angle = horizontal || x || bins ? 0 : clamp(options.angle ?? 0, 0, 70)
  const bottom = height - 25 - (angle ? 38 : 0) - (options.xTitle ? 18 : 0)
  const top = 10
  const nticks = Math.max(2, Math.floor((horizontal ? width * 0.6 : bottom - top) / (horizontal ? 60 : 40)))
  const scale = scaleLinear().domain([low, high])
  const automatic =
    !domain && !fit && !options.ticks && !horizontal && low === 0 && high > 0 && nticks >= 4
      ? positiveScale(high, Math.max(0, options.headroom ?? (lines.length ? 0.04 : 0)), !!options.integerTicks)
      : undefined
  if (automatic) scale.domain([0, automatic[4]])
  else if (!domain && !fit) scale.nice(nticks)
  const valueTicks = (options.ticks ?? automatic ?? scale.ticks(nticks)).filter(
    (v) =>
      finiteValue(v) &&
      v >= scale.domain()[0] &&
      v <= scale.domain()[1] &&
      (!options.integerTicks || Number.isInteger(v)),
  )
  const tickLabels = valueTicks.map(formatTick)
  const left = horizontal
    ? Math.min(140, width * 0.42)
    : labelGutter(tickLabels, {
        pad: 10,
        min: Math.max(28, options.valueGutter ?? 48),
        max: Math.max(28, width * 0.32),
      })
  const right = width - (horizontal ? Math.min(width / 5, labelGutter(tickLabels, { min: 15 }) / 2 + 4) : 10)
  scale.range(horizontal ? [left, right] : [bottom, top])
  const start = horizontal ? top : left
  const span = Math.max(1, horizontal ? bottom - top : right - left)
  const step = span / Math.max(1, count)
  const binScale = bins ? scaleLinear().domain(bins.domain).range([left, right]) : null
  const sampleScale =
    x && count
      ? scaleLinear()
          .domain([x[0], x[count - 1]])
          .range([left, right])
      : null
  const pointScale = !bars.length && count > 1 && !horizontal
  const at = (i: number) =>
    sampleScale && x ? sampleScale(x[i]) : pointScale ? start + (span * i) / (count - 1) : start + (i + 0.5) * step
  const nearest = (position: number) =>
    count === 0
      ? -1
      : sampleScale && x
        ? bisectCenter(x, sampleScale.invert(position))
        : clamp(
            pointScale ? Math.round(((position - start) * (count - 1)) / span) : Math.floor((position - start) / step),
            0,
            count - 1,
          )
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
  const labelsAt: { pos: number; anchor: number; text: string; full: string }[] = []
  if (!horizontal) {
    const rad = (angle * Math.PI) / 180
    const gap = Math.max(4, options.categoryGap ?? (bars.length ? 8 : 24))
    // Bound text measurement on long arrays. The collision check below uses the real glyph widths.
    let longest = 0
    const sample = Math.max(1, Math.ceil(count / 128))
    for (let i = 0; i < count; i += sample) longest = Math.max(longest, textWidth(labels[i], 11))
    if (count) longest = Math.max(longest, textWidth(labels[count - 1], 11))
    const projected = angle ? Math.min(longest, 42 / Math.sin(rad)) * Math.cos(rad) + 8 : longest
    const capacity = Math.max(2, 1 + Math.floor((span - (angle ? 0 : longest / 2)) / (projected + gap)))
    const numeric = binScale ?? sampleScale
    const candidates = numeric
      ? numeric.ticks(Math.max(2, Math.floor(span / 68))).map((v) => ({ anchor: numeric(v), full: formatX(v) }))
      : (options.categoryTicks ?? labelIndices(count, capacity))
          .filter((i) => i >= 0 && i < count)
          .map((i) => ({ anchor: at(i), full: labels[i] }))
    if (binScale && bins) {
      const [min, max] = bins.domain
      if (candidates[0]?.anchor !== left) candidates.unshift({ anchor: left, full: formatX(min) })
      if (candidates.at(-1)?.anchor !== right) candidates.push({ anchor: right, full: formatX(max) })
    }
    const boxes = candidates.map(({ anchor, full }) => {
      const limit = angle ? Math.min((anchor - 3) / Math.cos(rad), 42 / Math.sin(rad)) : span
      const text = clipText(full, Math.max(1, limit))
      const w = textWidth(text, 11)
      const pos = angle ? Math.min(width - 8, anchor) : clamp(anchor, w / 2 + 2, width - w / 2 - 2)
      return {
        pos,
        anchor,
        text,
        full,
        a: angle ? pos - w * Math.cos(rad) - 3 : pos - w / 2,
        b: angle ? pos + 6 : pos + w / 2,
      }
    })
    let edge = -6
    const end = boxes.at(-1)
    for (const box of boxes) {
      const { a, b, text, anchor, pos, full } = box
      if (!text || a < edge + 6 || labelsAt.at(-1)?.text === text) continue
      if (labelsAt.length && end && box !== end && b + 6 > end.a) continue
      labelsAt.push({ pos, text, anchor, full })
      edge = b
    }
  }
  const ticks = valueTicks.map((v, i) => ({ value: v, pos: scale(v), label: tickLabels[i] }))
  return { left, right, top, bottom, step, angle, at, nearest, scale, binScale, ticks, labelsAt, shown, rects, paths }
}
