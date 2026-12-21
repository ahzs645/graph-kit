import { scaleLinear, scaleLog, scaleTime, min, max, format, type ScaleContinuousNumeric } from 'd3'
import { robustDomain } from './axes.js'

type Domain = [number, number]
export type AxisKind = 'linear' | 'log' | 'time'
export interface Position { x: number; y: number; dx?: number }
export interface ScatterAxis {
  domain?: Domain
  clip?: Domain
  include?: number[]
  log?: boolean
  bands?: number
}

/** Five percent headroom and a common zero for a group of crossplots. */
export const crossSpan = (v: number[]) =>
  scaleLinear().domain([Math.min(0, min(v) ?? 0), (max(v) ?? 1) * 1.05]).nice().domain() as Domain

/** Label the 1, 2 and 5 ticks of each decade. */
export const logTickFormat = (v: unknown) => {
  const n = Number(v), m = Math.round(n / 10 ** Math.floor(Math.log10(n)))
  return [1, 2, 5].includes(m) ? (n >= 1 ? format('~s')(n) : String(+n.toPrecision(1))) : ''
}

function range(vals: number[], { domain, clip, include = [], log }: ScatterAxis): Domain {
  if (domain) return domain
  const r = robustDomain(vals, clip?.[0] ?? 0, clip?.[1] ?? 1, { include, fallback: log ? [0.1, 1] : [0, 1] }).domain
  return r[0] === r[1] ? (log ? [r[0] / 2, r[0] * 2] : [r[0] - 1, r[1] + 1]) : r
}

/** Compute ranges from the counted points. Clipping never changes the sample used by the fit. */
export function scatterDomains(points: readonly Position[], x: ScatterAxis = {}, y: ScatterAxis = {}, identity = false) {
  let xd: Domain = x.bands === undefined ? range(points.map(p => p.x), x) : [0, x.bands]
  let yd: Domain = y.bands === undefined ? range(points.map(p => p.y), y) : [y.bands, 0]
  if (identity) {
    const lo = Math.min(xd[0], yd[0]), hi = Math.max(xd[1], yd[1])
    xd = [x.log ? Math.max(lo, 1e-3) : Math.min(0, lo), hi]
    yd = [y.log ? Math.max(lo, 1e-3) : Math.min(0, lo), hi]
  }
  return { xd, yd }
}

export function scatterScale(kind: AxisKind, domain: Domain, pixels: Domain, nice: boolean) {
  const s = kind === 'time' ? scaleTime().domain(domain).range(pixels)
    : (kind === 'log' ? scaleLog() : scaleLinear()).domain(domain).range(pixels)
  if (nice) s.nice()
  // Time coordinates in point records are epoch milliseconds.
  return s as ScaleContinuousNumeric<number, number>
}

/** Use the same pixel position for the mark and its pointer target, including jitter and edge pinning. */
export function scatterPosition(x: ScaleContinuousNumeric<number, number>, y: ScaleContinuousNumeric<number, number>, pin: boolean) {
  const [x0, x1] = x.range(), [y1, y0] = y.range()
  return (p: Position) => {
    const cx = x(p.x) + (p.dx ?? 0), cy = y(p.y)
    return [pin ? Math.max(Math.min(x0, x1), Math.min(Math.max(x0, x1), cx)) : cx,
      pin ? Math.max(Math.min(y0, y1), Math.min(Math.max(y0, y1), cy)) : cy] as const
  }
}
