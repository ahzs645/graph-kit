/** Ranges, ticks and tick labels of printed axes. */
import type { Extent } from './analysis.js'
import { check, grouped, niceRange, niceTicks } from './report-core.js'
import { textWidth, wrapText, type Type } from './report-text.js'
import { tidy } from './print-pen.js'
import { moments, timeLabels, timeSteps } from './report-time.js'

export type Tick = { value: number; label: string }
export interface Axis {
  lo: number
  hi: number
  title?: string
  /** Ticks chosen by the figure. Otherwise round values that fit. */
  fixed?: Tick[]
  minor?: number[]
  /** Names of groups, without tick marks. */
  category?: boolean
  /** Runs to the left, or down the page. */
  reverse?: boolean
  log?: boolean
  /** Ticks at decades, or at months and years, chosen for the room there is. */
  auto?: 'decades' | 'time'
  /** Ticks without labels or a title, for a plot that shares them with its neighbour. */
  bare?: boolean
  /** The title is printed once for several plots, not on this one. */
  once?: boolean
  format?: (v: number) => string
}
/** Ticks with the lines of each label, and which labels are printed. */
export interface Labels {
  ticks: Tick[]
  lines: string[][]
  shown: boolean[]
  turned: boolean
  minor?: number[]
}
/** Length of an axis in its units, or in decades. */
export const span = (axis: Axis) => (axis.log ? Math.log10(axis.hi / axis.lo) : axis.hi - axis.lo)
/** Numbers of one axis share their decimals and use a true minus sign. */
export function numbers(values: number[], format?: (v: number) => string): Tick[] {
  if (format) return values.map((value) => ({ value, label: format(tidy(value)).replace(/^-/, '−') }))
  const top = Math.max(...values.map(Math.abs))
  if (top >= 1e6 || (top > 0 && top < 1e-3)) {
    const power = Math.floor(Math.log10(top) + 1e-9)
    const digits = [...String(power)].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])).join('')
    return values.map((value) => ({ value, label: value ? String(tidy(value / 10 ** power)).replace('-', '−') + '×10' + digits : '0' }))
  }
  let precision = 5
  while (precision < 12 && new Set(values.map((v) => v.toPrecision(precision))).size !== values.length) precision++
  const plain = values.map((v) => String(Number(v.toPrecision(precision))))
  const decimals = Math.min(12, Math.max(...plain.map((s) => (s.includes('e') ? 6 : (s.split('.')[1]?.length ?? 0)))))
  return values.map((value, i) => {
    const s = Number(plain[i]).toFixed(decimals)
    return { value, label: (Math.abs(value) >= 1e4 ? grouped(Number(s)) : s).replace(/^-/, '−') }
  })
}
export const steps = (lo: number, hi: number, step: number) => {
  check((hi - lo) / step <= 100, 'too many ticks')
  return Array.from({ length: Math.floor((hi - lo) / step + 1e-9) + 1 }, (_, i) => tidy(lo + i * step))
}

export function minorTicks(axis: Axis, ticks: Tick[]): number[] {
  if (axis.minor) return axis.minor
  if (axis.category || axis.log || ticks.length < 2) return []
  const step = ticks[1].value - ticks[0].value
  if (ticks.some((t, i) => i && Math.abs(t.value - ticks[i - 1].value - step) > step * 1e-6)) return []
  const lead = Math.round(step / 10 ** Math.floor(Math.log10(step) + 1e-9))
  const part = step / (lead === 2 ? 4 : 5)
  const out: number[] = []
  for (let v = ticks[0].value - step; v < axis.hi; v += part) {
    const near = (v - ticks[0].value) / step
    if (v > axis.lo && Math.abs(near - Math.round(near)) > 1e-6) out.push(v)
  }
  return out
}

export const scale = (axis: Axis, from: number, to: number) => {
  const of = axis.log ? Math.log10 : (v: number) => v
  const lo = of(axis.lo), span = of(axis.hi) - lo
  const [a, b] = axis.reverse ? [to, from] : [from, to]
  return (v: number) => a + ((of(v) - lo) / span) * (b - a)
}

/** The value at a share of an axis. */
export function scaleBack(axis: Axis): (share: number) => number {
  if (!axis.log) return (t) => axis.lo + t * (axis.hi - axis.lo)
  const lo = Math.log10(axis.lo), hi = Math.log10(axis.hi)
  return (t) => 10 ** (lo + t * (hi - lo))
}

/** Ticks of a log axis: decades, or parts of them on a short one, with 2 to 9 between. `room` says whether labels
 * have space at their places. */
function decadeLabels(axis: Axis, length: number, room: (ticks: Tick[]) => boolean, type: Type): Labels {
  const at = scale(axis, 0, length)
  const lowest = Math.floor(Math.log10(axis.lo) + 1e-9), highest = Math.ceil(Math.log10(axis.hi) - 1e-9)
  const inside = (v: number) => v >= axis.lo * (1 - 1e-9) && v <= axis.hi * (1 + 1e-9)
  const parts = (digits: number[], every = 1) => {
    const out: number[] = []
    for (let p = lowest; p <= highest; p++) if (p % every === 0) for (const d of digits) out.push(Number((d * 10 ** p).toPrecision(12)))
    return out.filter(inside)
  }
  const name = (values: number[]): Tick[] => {
    if (axis.format) return values.map((value) => ({ value, label: axis.format!(value) }))
    const plain = values.every((v) => v >= 0.99e-3 && v < 1e5)
    return values.map((value) => {
      if (plain) return { value, label: value >= 1e4 ? grouped(value) : String(tidy(value)) }
      const [m, e] = value.toExponential(3).split('e'), front = Number(m)
      return { value, label: (front === 1 ? '' : front + '×') + `10^{${Number(e)}}` }
    })
  }
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  const decades = span(axis)
  // Within one decade the ticks are close to even, so round steps read best.
  const sets = [
    ...(decades < 0.5 ? [niceTicks(axis.lo, axis.hi, 6), niceTicks(axis.lo, axis.hi, 4), niceTicks(axis.lo, axis.hi, 2)].map((v) => v.filter((n) => n > 0 && inside(n))) : []),
    ...(decades <= 1.05 ? [parts(all), parts([1, 2, 3, 5, 7])] : []),
    ...(decades < 3 ? [parts([1, 2, 5])] : []),
    ...[1, 2, 3, 4, 5, 10, 20, 50].map((k) => parts([1], k)),
    parts([1, 3]), parts(all), [axis.lo, axis.hi],
  ]
  const values = sets.find((v) => v.length > 1 && v.length <= 10 && room(name(v))) ?? sets.find((v) => v.length > 1)!
  const ticks = name(values)
  const each = length / Math.max(decades, 1e-9)
  const between = each > type.size * 1.6 ? parts(all) : each > type.size * 0.35 ? parts([1]) : []
  const minor = decades < 0.5 && !values.every((v) => between.includes(v)) ? [] : between.filter((v) => !values.some((t) => Math.abs(at(t) - at(v)) < 0.01))
  return { ticks, lines: ticks.map((t) => [t.label]), shown: ticks.map(() => true), turned: false, minor }
}

/** Ticks of a date axis at the finest step whose labels have room. */
function dateLabels(axis: Axis, width: number, type: Type): Labels {
  const at = scale(axis, 0, width), gap = type.size * 0.7
  const wide = (v = '') => textWidth(v, type)
  let found: Labels | undefined
  for (const { unit, every, long, between } of timeSteps) {
    if (span(axis) / long > 40) continue
    const values = moments(unit, every, axis.lo, axis.hi)
    if (values.length < 2 && found) break
    const lines = timeLabels(unit, values)
    // The first label may give up its second line to the next one, which says as much.
    const seconds = lines.flatMap((l, i) => (l[1] ? [i] : []))
    const clash = (i: number, j: number, k: number) => Math.abs(at(values[j]) - at(values[i])) < (wide(lines[i][k]) + wide(lines[j][k])) / 2 + gap
    if (seconds.length > 1 && clash(seconds[0], seconds[1], 1)) lines[seconds.shift()!].pop()
    if (values.some((_, i) => i && clash(i - 1, i, 0)) || seconds.some((j, i) => i && clash(seconds[i - 1], j, 1))) continue
    const minor = between.map(([u, n]) => moments(u, n, axis.lo, axis.hi)).find((v) => v.length > 1 && Math.abs(at(v[v.length - 1]) - at(v[0])) / (v.length - 1) >= type.size * 0.35)
    found = { ticks: values.map((value, i) => ({ value, label: lines[i].join(' ') })), lines, shown: values.map(() => true), turned: false, minor: minor?.filter((v) => !values.includes(v)) ?? [] }
    if (values.length > 1) return found
  }
  if (found && found.ticks.length) return found
  // A range without a round moment in it names its ends.
  const ends = [axis.lo, axis.hi]
  const lines = timeLabels('minute', ends)
  return { ticks: ends.map((value, i) => ({ value, label: lines[i].join(' ') })), lines, shown: [true, true], turned: false, minor: [] }
}

/** Labels under a plot: on one line, wrapped, or turned on end, and thinned when even that is too tight. */
export function bottomLabels(axis: Axis, width: number, type: Type): Labels {
  const at = scale(axis, 0, width)
  const gap = type.size * 0.6
  const fits = (ticks: Tick[], widths: number[]) =>
    ticks.every((t, i) => !i || Math.abs(at(t.value) - at(ticks[i - 1].value)) >= (widths[i] + widths[i - 1]) / 2 + gap)
  const measure = (lines: string[][]) => lines.map((l) => Math.max(...l.map((v) => textWidth(v, type))))
  if (!axis.fixed && axis.auto === 'decades') return decadeLabels(axis, width, (t) => fits(t, t.map((v) => textWidth(v.label, type))), type)
  if (!axis.fixed && axis.auto === 'time') return dateLabels(axis, width, type)
  if (!axis.fixed) {
    let ticks: Tick[] = []
    for (let n = Math.max(1, Math.min(6, Math.floor(width / (type.size * 3)))); n >= 1; n--) {
      ticks = numbers(niceTicks(axis.lo, axis.hi, n), axis.format)
      if (fits(ticks, ticks.map((t) => textWidth(t.label, type)))) break
    }
    return { ticks, lines: ticks.map((t) => [t.label]), shown: ticks.map(() => true), turned: false }
  }
  const ticks = axis.fixed
  const all = ticks.map(() => true)
  let lines = ticks.map((t) => [t.label])
  if (fits(ticks, measure(lines))) return { ticks, lines, shown: all, turned: false }
  const slot = Math.min(...ticks.slice(1).map((t, i) => Math.abs(at(t.value) - at(ticks[i].value)))) - gap
  if (ticks.some((t) => /\s/.test(t.label))) {
    lines = ticks.map((t) => wrapText(t.label, slot, type, type.size, 3))
    if (fits(ticks, measure(lines))) return { ticks, lines, shown: all, turned: false }
    lines = ticks.map((t) => [t.label])
  }
  // Numbers read well at intervals, and so do decades. Names do not.
  const shown = (keep: (i: number) => boolean) => ticks.map((_, i) => keep(i))
  if (ticks.every((t) => /^[−\d.,%]+$/.test(t.label))) {
    if (axis.log) {
      const decade = ticks.map((t) => /^1?0?[.,\d]*$/.test(t.label) && Math.abs(Math.log10(t.value) % 1) < 1e-9)
      const kept = ticks.filter((_, i) => decade[i])
      if (kept.length > 1 && fits(kept, kept.map((t) => textWidth(t.label, type)))) return { ticks, lines, shown: decade, turned: false }
    }
    for (let k = 2; k <= ticks.length; k++) {
      const kept = ticks.filter((_, i) => i % k === 0)
      if (fits(kept, kept.map((t) => textWidth(t.label, type)))) return { ticks, lines, shown: shown((i) => i % k === 0), turned: false }
    }
  }
  const k = Math.ceil((type.size * 1.1) / Math.max(0.01, slot + gap))
  check(!axis.category || k === 1, 'too many groups for this width, set a greater width')
  return { ticks, lines, shown: shown((i) => i % k === 0), turned: true }
}

export function sideLabels(axis: Axis, height: number, room: number, type: Type): Labels {
  if (!axis.fixed && axis.auto === 'decades') {
    const place = scale(axis, 0, height)
    return decadeLabels(axis, height, (t) => t.every((v, i) => !i || Math.abs(place(v.value) - place(t[i - 1].value)) >= type.size * 1.25), type)
  }
  const ticks = axis.fixed ?? numbers(niceTicks(axis.lo, axis.hi, Math.max(1, Math.min(6, Math.floor(height / (type.size * 2.2))))), axis.format)
  const at = scale(axis, 0, height)
  const near = Math.min(...ticks.slice(1).map((t, i) => Math.abs(at(t.value) - at(ticks[i].value))))
  let lines = ticks.map((t) => (axis.category ? wrapText(t.label, room, type, type.size, near > type.size * 2.4 ? 2 : 1) : [t.label]))
  const k = ticks.length > 1 ? Math.ceil((type.size * 1.1) / near - 1e-6) : 1
  if (axis.category) {
    check(k === 1, `${ticks.length} rows need a taller panel`)
    if (near < type.size * 2.3) lines = ticks.map((t) => [t.label])
  }
  return { ticks, lines, shown: ticks.map((_, i) => i % k === 0), turned: false }
}

/** The range one axis would have alone. Chosen limits stay as they are and automatic ones end on round values. */
export type Reach = { lo: number; hi: number; min?: number; max?: number; pad?: boolean; round?: boolean; log?: boolean }
export function reach({ lo, hi, min, max, pad, round = true, log }: Reach): Extent {
  if (log) {
    if (lo === hi) {
      lo /= 2
      hi *= 2
    }
    const room = pad ? (hi / lo) ** 0.03 : 1
    // A step such as 0.3 or 15 is round enough on a log axis. The next decade could leave half of it empty.
    const digit = (v: number, way: (n: number) => number) => {
      const power = 10 ** Math.floor(Math.log10(v) + 1e-9)
      const unit = v / power < 5 ? power / 2 : power
      return Number((way(v / unit + (way === Math.floor ? 1e-9 : -1e-9)) * unit).toPrecision(12))
    }
    const from = min ?? (round ? digit(lo / room, Math.floor) : lo / room), to = max ?? (round ? digit(hi * room, Math.ceil) : hi * room)
    check(to > from, 'axis maximum must exceed minimum')
    return [from, to]
  }
  if (lo === hi) {
    const d = Math.max(1, Math.abs(lo) * 0.05)
    lo -= d
    hi += d
  }
  // Leave room for whole markers, but never pad a positive measurement below zero.
  const room = pad ? (hi - lo) * 0.03 : 0
  const from = min ?? (lo >= 0 ? Math.max(0, lo - room) : lo - room)
  const to = max ?? (hi <= 0 ? Math.min(0, hi + room) : hi + room)
  check(to > from, 'axis maximum must exceed minimum')
  const nice = round ? niceRange(from, to) : [from, to]
  return [min ?? nice[0], max ?? nice[1]]
}
/** Equal axes: the wider of the two ranges, so nothing that either axis would show is lost. */
export function together(x: Reach, y: Reach): Extent {
  const lo = Math.min(x.min ?? x.lo, y.min ?? y.lo), hi = Math.max(x.max ?? x.hi, y.max ?? y.hi)
  const chosen = (v: number, a?: number, c?: number) => (v === a || v === c ? v : undefined)
  return reach({ lo, hi, min: chosen(lo, x.min, y.min), max: chosen(hi, x.max, y.max), pad: x.pad || y.pad, log: x.log })
}

