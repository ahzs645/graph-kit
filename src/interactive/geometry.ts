export type XYDomain = readonly [number, number, number, number]
export type XYSelection = readonly [number, number, number, number]
export type NumericRange = readonly [number, number] | null
export interface PlotInsets {
  left: number
  right: number
  top: number
  bottom: number
}

/** Insets include both chart margins and axis sizes. Supply the same geometry to axes and interactions. */
export function plotBounds(width: number, height: number, bottom = 0, insets?: PlotInsets) {
  const edges = insets ?? { left: 45, right: 12, top: 8, bottom: bottom + 30 }
  return {
    left: edges.left,
    top: edges.top,
    width: Math.max(1, width - edges.left - edges.right),
    height: Math.max(1, height - edges.top - edges.bottom),
  }
}

/** Nulls stay gaps, zero stays an observation; invalid numbers cannot poison axis domains. */
export function numericExtent(
  values: Iterable<number | null | undefined>,
  fallback: readonly [number, number] = [0, 1],
): readonly [number, number] {
  let min = Infinity
  let max = -Infinity
  for (const value of values) {
    if (value == null || !Number.isFinite(value)) continue
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  if (min === Infinity) return fallback
  return min === max ? [min - 0.5, max + 0.5] : [min, max]
}

/** Map a controlled range onto a sorted navigator, including ranges outside its data. */
export function rangeIndices(values: readonly number[], range: NumericRange): readonly [number, number] {
  if (!values.length) return [0, 0]
  if (!range) return [0, values.length - 1]
  const first = values.findIndex((value) => value >= range[0])
  const start = first < 0 ? values.length - 1 : first
  let end = start
  for (let index = start; index < values.length && values[index] <= range[1]; index++) end = index
  return [start, end]
}

/** An inclusive source window, also used for linked chart callbacks. */
export function selectedRange(xs: readonly number[], a: number, b: number): NumericRange {
  const lo = Math.max(0, Math.min(a, b)),
    hi = Math.min(xs.length - 1, Math.max(a, b))
  if (!xs.length || (lo === 0 && hi === xs.length - 1) || hi < lo) return null
  return [xs[lo], xs[hi]]
}

export function nearestIndex(xs: readonly number[], x: number, lo = 0, hi = xs.length - 1) {
  if (!xs.length) return -1
  const start = lo
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (xs[mid] < x) lo = mid + 1
    else hi = mid
  }
  return lo > start && x - xs[lo - 1] <= xs[lo] - x ? lo - 1 : lo
}

/** Physical spacing with separate slots for repeated timestamps. */
export function columnSpans(xs: readonly number[]) {
  const result: { left: number; right: number }[] = []
  for (let i = 0; i < xs.length; ) {
    let end = i + 1
    while (end < xs.length && xs[end] === xs[i]) end++
    const before = i ? xs[i] - xs[i - 1] : Infinity
    const after = end < xs.length ? xs[end] - xs[i] : Infinity
    const span = Math.min(before, after) === Infinity ? 1 : Math.min(before, after)
    for (let j = i; j < end; j++) {
      const from = xs[i] - span / 2 + (span * (j - i)) / (end - i)
      result.push({ left: from, right: from + span / (end - i) })
    }
    i = end
  }
  return result
}

/** Selection in data coordinates. Round trips through exactly the same plot box as the marks. */
export function projectDomain(domain: XYDomain, box: ReturnType<typeof plotBounds>) {
  const [x0, x1, y0, y1] = domain
  return {
    x: (n: number) => box.left + ((n - x0) / (x1 - x0)) * box.width,
    y: (n: number) => box.top + ((y1 - n) / (y1 - y0)) * box.height,
    invert: (x: number, y: number) =>
      [x0 + ((x - box.left) / box.width) * (x1 - x0), y1 - ((y - box.top) / box.height) * (y1 - y0)] as const,
  }
}
export function zoomDomain(domain: XYDomain, factor = 0.5): XYDomain {
  const [x0, x1, y0, y1] = domain
  const dx = ((x1 - x0) * (1 - factor)) / 2,
    dy = ((y1 - y0) * (1 - factor)) / 2
  return [x0 + dx, x1 - dx, y0 + dy, y1 - dy]
}
