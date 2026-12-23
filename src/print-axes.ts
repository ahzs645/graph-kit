/** Ranges, ticks and tick labels of printed axes. */
import type { Extent } from './analysis.js'
import { check, grouped, niceRange, niceTicks } from './report-core.js'
import { textWidth, wrapText, type Type } from './report-text.js'
import { tidy } from './print-pen.js'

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
  /** Runs down the page or to the left. */
  reverse?: boolean
  log?: boolean
  /** Ticks at decades, or at months and years, chosen for the room there is. */
  auto?: 'decades' | 'time'
  /** Ticks without labels or a title, for a plot that shares them with its neighbour. */
  bare?: boolean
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

/** Labels under a plot: on one line, wrapped, or turned on end, and thinned when even that is too tight. */
export function bottomLabels(axis: Axis, width: number, type: Type): Labels {
  const at = scale(axis, 0, width)
  const gap = type.size * 0.6
  const fits = (ticks: Tick[], widths: number[]) =>
    ticks.every((t, i) => !i || Math.abs(at(t.value) - at(ticks[i - 1].value)) >= (widths[i] + widths[i - 1]) / 2 + gap)
  const measure = (lines: string[][]) => lines.map((l) => Math.max(...l.map((v) => textWidth(v, type))))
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
export type Reach = { lo: number; hi: number; min?: number; max?: number; pad?: boolean; round?: boolean }
export function reach({ lo, hi, min, max, pad, round = true }: Reach): Extent {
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
  return reach({ lo, hi, min: chosen(lo, x.min, y.min), max: chosen(hi, x.max, y.max), pad: x.pad || y.pad })
}

