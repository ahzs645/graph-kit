import { scaleLinear } from 'd3'
import { columnSpans, nearestIndex, numericExtent, rangeIndices, type NumericRange } from './geometry.js'
import type { ChartReference, SeriesStyle, TimelineRow } from './types.js'

export interface TimelineOptions {
  rows: readonly TimelineRow[]
  series: readonly SeriesStyle[]
  range?: NumericRange
  /** A fixed window that may reach past the readings, such as the last 24 hours. */
  xDomain?: readonly [number, number]
  yDomain?: readonly [number, number]
  rightDomain?: readonly [number, number]
  references?: readonly ChartReference[]
}
export const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(v)

export function timelineLayout({
  rows,
  series,
  range = null,
  xDomain: window,
  yDomain,
  rightDomain,
  references = [],
}: TimelineOptions) {
  if (!rows.length) throw Error('A timeline requires observations')
  const xs = rows.map((r) => r.x)
  if (xs.some((x, i) => !Number.isFinite(x) || (i > 0 && xs[i - 1] > x)))
    throw Error('Expected sorted numeric positions')
  const [first, last] = rangeIndices(xs, range)
  const visible = rows.slice(first, last + 1)
  const bars = series.filter((item) => item.kind === 'bar')
  const slots = bars.length ? columnSpans(visible.map((row) => row.x)) : null
  const xDomain =
    window ?? (slots ? ([slots[0].left, slots[slots.length - 1].right] as const) : numericExtent([xs[first], xs[last]]))
  const domain = (side: 'left' | 'right', requested?: readonly [number, number]) => {
    if (requested) return requested
    const items = series.filter((s) => (s.axis ?? 'left') === side)
    function* readings() {
      for (const s of items) {
        if (s.kind === 'bar') yield 0
        for (const row of visible) yield row[s.id]
      }
      if (side === 'left') for (const ref of references) if (ref.extendScale) yield ref.value
    }
    const [lo, hi] = scaleLinear().domain(numericExtent(readings())).nice(5).domain()
    return [lo, hi] as const
  }
  const left = domain('left', yDomain)
  const right = series.some((s) => s.axis === 'right') ? domain('right', rightDomain) : undefined
  const centers = slots?.map((s) => (s.left + s.right) / 2)
  return {
    xs,
    first,
    last,
    visible,
    xDomain,
    left,
    right,
    bars,
    slots,
    nearest: (x: number) => (centers ? first + nearestIndex(centers, x) : nearestIndex(xs, x, first, last)),
  }
}
