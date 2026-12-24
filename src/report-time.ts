/** Dates on an axis. All of them are in UTC, so that a chart prints alike everywhere. */
import { check, record } from './report-core.js'

const written = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?)?(Z|[+-]\d{2}:?\d{2})?$/i
const pad = (n: number | string) => String(n).padStart(2, '0')

/** Milliseconds since 1970 for a date such as 2024-03, 2024-03-05 or 2024-03-05 14:30, read as UTC unless it names a
 * zone. Undefined for anything else, and for days that do not exist. */
export function parseTime(text: string): number | undefined {
  const m = written.exec(text.trim())
  if (!m) return undefined
  const [, year, month, day = '1', hour = '0', minute = '0', second = '0', zone = 'Z'] = m
  const at = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second))
  const date = new Date(at)
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return undefined
  if (/z/i.test(zone)) return at
  const [hours, minutes] = [Number(zone.slice(1, 3)), Number(zone.slice(-2))]
  return at - (zone[0] === '-' ? -1 : 1) * (hours * 60 + minutes) * 60000
}
/** A date, with its time when that is not midnight. */
export function timeText(at: number): string {
  if (Math.abs(at) > 8.64e15) return String(at)
  const text = new Date(at).toISOString()
  return at % 86400000 === 0 ? text.slice(0, 10) : text.slice(0, at % 60000 ? 19 : 16) + 'Z'
}

/** Replace the written dates of a chart with a date axis by numbers. */
export function withTimes(data: Record<string, unknown>): Record<string, unknown> {
  const raw = record(data.options)
  if (raw.xScale !== 'time') return data
  const at = (v: unknown) => {
    if (typeof v !== 'string') return v
    const time = parseTime(v)
    check(time !== undefined, `cannot read the date ${JSON.stringify(v.slice(0, 30))}, write it as 2024-03-05 or 2024-03-05 14:30`)
    return time
  }
  const each = (list: unknown, edit: (v: Record<string, unknown>) => Record<string, unknown>) => (Array.isArray(list) ? list.map((v) => edit(record(v))) : list)
  const options: Record<string, unknown> = { ...raw, xMin: at(raw.xMin), xMax: at(raw.xMax), xTicks: each(raw.xTicks, (t) => ({ ...t, value: at(t.value) })),
    annotations: each(raw.annotations, (a) => (a.axis === 'x' ? { ...a, value: at(a.value) } : a)),
    shades: each(raw.shades, (a) => (a.axis === 'x' ? { ...a, from: at(a.from), to: at(a.to) } : a)) }
  return { ...data, options, series: each(data.series, (s) => ({ ...s, points: Array.isArray(s.points) ? s.points.map((p) => (Array.isArray(p) && typeof p[0] === 'string' ? [at(p[0]), ...p.slice(1)] : p)) : s.points })) }
}

const minute = 60000, hour = 60 * minute, day = 24 * hour
export const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
type Unit = 'minute' | 'hour' | 'day' | 'month' | 'year'
interface Step {
  unit: Unit
  every: number
  /** About how long. */
  long: number
  /** Unlabelled ticks between, finest first. */
  between: [Unit, number][]
}
const step = (unit: Unit, every: number, ...between: [Unit, number][]): Step => ({ unit, every, long: every * { minute, hour, day, month: 30.44 * day, year: 365.25 * day }[unit], between })
export const timeSteps: readonly Step[] = [
  step('minute', 1), step('minute', 5, ['minute', 1]), step('minute', 15, ['minute', 5]), step('minute', 30, ['minute', 10]),
  step('hour', 1, ['minute', 15]), step('hour', 3, ['hour', 1]), step('hour', 6, ['hour', 1]), step('hour', 12, ['hour', 3]),
  step('day', 1, ['hour', 6]), step('day', 2, ['day', 1]), step('day', 7, ['day', 1]),
  step('month', 1), step('month', 2, ['month', 1]), step('month', 3, ['month', 1]), step('month', 6, ['month', 1]),
  step('year', 1, ['month', 1], ['month', 3]), step('year', 2, ['month', 6], ['year', 1]), step('year', 5, ['year', 1]), step('year', 10, ['year', 1], ['year', 5]),
  step('year', 20, ['year', 5], ['year', 10]), step('year', 50, ['year', 10]), step('year', 100, ['year', 10], ['year', 50]),
]
/** The round moments of a unit within a range. */
export function moments(unit: Unit, every: number, lo: number, hi: number): number[] {
  const out: number[] = []
  if (unit === 'month' || unit === 'year') {
    const by = unit === 'year' ? every * 12 : every
    const start = new Date(lo)
    for (let m = Math.floor((start.getUTCFullYear() * 12 + start.getUTCMonth()) / by) * by; out.length < 2000; m += by) {
      const at = new Date(0)
      at.setUTCFullYear(Math.floor(m / 12), ((m % 12) + 12) % 12, 1)
      if (at.getTime() > hi) break
      if (at.getTime() >= lo) out.push(at.getTime())
    }
    return out
  }
  const by = every * { minute, hour, day }[unit]
  // The first of January 1970 was a Thursday, and weeks start on Monday.
  const from = unit === 'day' && every === 7 ? 4 * day : 0
  for (let v = Math.ceil((lo - from) / by) * by + from; v <= hi && out.length < 2000; v += by) out.push(v)
  return out
}
/** Two lines for each tick: the step itself, and below it the month, year or day it belongs to, where that begins. */
export function timeLabels(unit: Unit, values: readonly number[]): string[][] {
  let last = ''
  return values.map((v) => {
    const t = new Date(v), year = String(t.getUTCFullYear()), month = monthNames[t.getUTCMonth()], date = t.getUTCDate() + ' ' + month + ' ' + year
    if (unit === 'year') return [year]
    const [first, group] = unit === 'month' ? [month, year] : unit === 'day' ? [String(t.getUTCDate()), month + ' ' + year] : [pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes()), date]
    if (group === last) return [first]
    last = group
    return [first, group]
  })
}
