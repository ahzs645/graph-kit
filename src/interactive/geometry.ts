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
  function bound(v: number, upper: boolean) {
    let a = 0,
      b = values.length
    while (a < b) {
      const mid = (a + b) >>> 1
      if (values[mid] < v || (upper && values[mid] === v)) a = mid + 1
      else b = mid
    }
    return a
  }
  const first = Math.min(values.length - 1, bound(range[0], false))
  return [first, Math.max(first, bound(range[1], true) - 1)]
}

/** Move an inclusive window without shifting its length at a boundary. */
export function stepWindow(xs: readonly number[], first: number, last: number, key: string, focus = -1) {
  if (key === '0') return null
  const length = last - first + 1
  const move = Math.max(1, Math.floor(length / 4))
  const count =
    key === '-'
      ? Math.min(xs.length, Math.max(2, length * 2))
      : key === '+' || key === '='
        ? Math.max(1, Math.ceil(length / 2))
        : length
  const center = focus >= first && focus <= last ? focus : (first + last) / 2
  const from =
    key === 'PageUp' ? first - move : key === 'PageDown' ? first + move : Math.round(center - (count - 1) / 2)
  const a = Math.max(0, Math.min(xs.length - count, from))
  return selectedRange(xs, a, a + count - 1)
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

/** Keep keyboard panning and zooming inside the caller's actual observations. */
export function changeViewport(domain: XYDomain, extent: XYDomain, key: string): XYDomain | null {
  const [l, r, b, t] = domain
  const x = r - l,
    y = t - b
  const proposed = key === '-' ? zoomDomain(domain, 2) : key === '+' || key === '=' ? zoomDomain(domain) : domain
  const dx = key === 'ArrowRight' ? x / 5 : key === 'ArrowLeft' ? -x / 5 : 0
  const dy = key === 'ArrowUp' ? y / 5 : key === 'ArrowDown' ? -y / 5 : 0
  const fit = (a: number, z: number, lo: number, hi: number, delta: number) => {
    const size = Math.min(z - a, hi - lo)
    const from = Math.max(lo, Math.min(hi - size, a + delta))
    return [from, Math.min(hi, from + size)]
  }
  const [x0, x1] = fit(proposed[0], proposed[1], extent[0], extent[1], dx)
  const [y0, y1] = fit(proposed[2], proposed[3], extent[2], extent[3], dy)
  if (!(x1 > x0 && y1 > y0)) return domain
  const result: XYDomain = [x0, x1, y0, y1]
  return result.every((v, i) => v === extent[i]) ? null : result
}
