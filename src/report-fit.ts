/** A straight line fitted to one scatter series, drawn from the shared regression code. */
import { confidence, lineInterval, type FitCI } from './regressionCI.js'
import { check, color, label, number, record, type Point } from './report-core.js'
import type { ErrorBar } from './report-xy.js'
import { mean, originFit, regression } from './stats.js'

export const fitMethods = ['ols', 'deming', 'york', 'origin'] as const
export type FitMethod = (typeof fitMethods)[number]
export const fitStatistics = ['equation', 'ci', 'r2', 'rmse', 'n', 'method'] as const
export type FitStatistic = (typeof fitStatistics)[number]
export const fitBoxes = ['inside-top-left', 'inside-top-right', 'inside-bottom-left', 'inside-bottom-right'] as const
export interface FitLayer {
  /** ols: errors in Y alone. deming: errors in both, in one ratio. york: the errors of each point.
   * origin: least squares through zero. */
  method: FitMethod
  /** For deming: variance of the Y error over variance of the X error. The default of 1 is orthogonal regression. */
  lambda?: number
  /** Shade the 95 % confidence band of the line. */
  band?: boolean
  /** Corner of the box of statistics, or false for none. The default is a corner clear of the data. */
  box?: (typeof fitBoxes)[number] | false
  /** Statistics in the box. All of them by default. */
  show?: FitStatistic[]
  /** Colour of the line and its band. The default is that of the series. */
  color?: string
  /** Lengths of dash and gap. Solid by default. */
  dash?: string
  lineWidthPt?: number
  /** An entry of its own in the legend. A line in its own colour has one anyway. */
  label?: string
}
type Fitted = { points: Point[]; xErrors?: ErrorBar[]; yErrors?: ErrorBar[]; fit?: FitLayer }

/** One standard deviation from an error bar, which a York fit needs to be the same on both sides. */
function deviation(error: ErrorBar | undefined): number {
  const one = Array.isArray(error) ? (error[0] === error[1] ? error[0] : 0) : (error ?? 0)
  check(one > 0, 'a York fit needs an X and a Y error above zero for every point, the same on both sides')
  return one
}

export function readFit(input: unknown, series: Omit<Fitted, 'fit'>, view: string): FitLayer {
  const raw = record(input)
  check(view === 'scatter', 'a fit needs a scatter plot')
  check(fitMethods.includes(raw.method as FitMethod), 'unknown fit method')
  const fit: FitLayer = { method: raw.method as FitMethod }
  if (raw.lambda !== undefined) {
    check(fit.method === 'deming' && number(raw.lambda) && raw.lambda > 0, 'lambda is a variance ratio above zero for a Deming fit')
    fit.lambda = raw.lambda
  }
  if (raw.band !== undefined) {
    check(typeof raw.band === 'boolean', 'invalid fit band')
    fit.band = raw.band
  }
  if (raw.box !== undefined) {
    check(raw.box === false || fitBoxes.includes(raw.box as (typeof fitBoxes)[number]), 'invalid fit box')
    fit.box = raw.box as FitLayer['box']
  }
  if (raw.show !== undefined) {
    check(Array.isArray(raw.show) && raw.show.every((v) => fitStatistics.includes(v)), 'unknown fit statistic')
    fit.show = [...raw.show]
  }
  if (raw.color !== undefined) fit.color = color(raw.color)
  if (raw.dash !== undefined) {
    check(typeof raw.dash === 'string' && /^[0-9. ]{0,40}$/.test(raw.dash), 'invalid dash pattern')
    fit.dash = raw.dash
  }
  if (raw.lineWidthPt !== undefined) {
    check(number(raw.lineWidthPt) && raw.lineWidthPt >= 0.25 && raw.lineWidthPt <= 6, 'a fit line is 0.25 to 6 pt wide')
    fit.lineWidthPt = raw.lineWidthPt
  }
  if (raw.label !== undefined) fit.label = label(raw.label)
  if (fit.method === 'york') series.points.forEach((_, i) => (deviation(series.xErrors?.[i]), deviation(series.yErrors?.[i])))
  return fit
}

export interface FitResult {
  n: number
  slope: number
  intercept: number
  /** Squared correlation. Through the origin it is the uncentred 1 - RSS / sum of y squared. */
  r2: number
  /** Root mean square of the vertical distances from this line, over n. */
  rmse: number
  /** 95 % intervals of the slope and intercept from 500 bootstrap resamples of whole points. Null below 8 points. */
  ci: FitCI | null
}

// An editor redraws on every keystroke, and the resampling is the slow part.
const recent = new Map<string, FitResult>()

/** The numbers behind a series' fit, over all of its points, including any outside the axis limits. */
export function seriesFit(series: Fitted): FitResult {
  const { fit } = series
  check(fit, 'the series has no fit')
  const x = series.points.map((p) => p[0]), y = series.points.map((p) => p[1])
  const { method, lambda = 1 } = fit
  const errors = method === 'york' ? { sigmaX: x.map((_, i) => deviation(series.xErrors?.[i])), sigmaY: x.map((_, i) => deviation(series.yErrors?.[i])) } : {}
  const key = [method, lambda, x, y, errors.sigmaX, errors.sigmaY].join('|')
  const known = recent.get(key)
  if (known) return known
  const stats = regression(x, y, { ...(method === 'deming' || method === 'york' ? { errorsInVariables: true, lambda } : {}), ...errors })
  check(stats, 'a fit needs three points or more that differ in X and in Y')
  const origin = method === 'origin' ? originFit(x, y) : null
  const slope = method === 'ols' ? stats.slope : method === 'deming' ? stats.demingSlope : method === 'york' ? stats.yorkSlope : origin!.slope
  const intercept = method === 'ols' ? stats.intercept : method === 'deming' ? stats.demingIntercept : method === 'york' ? stats.yorkIntercept : 0
  check(slope !== null && intercept !== null && Number.isFinite(slope), 'the ' + method + ' fit has no solution for these points')
  const result: FitResult = {
    n: stats.n, slope, intercept,
    r2: origin ? origin.r2 : stats.r2,
    rmse: Math.sqrt(mean(x.map((v, i) => (y[i] - intercept - slope * v) ** 2))),
    ci: confidence(stats, method),
  }
  if (recent.size >= 16) recent.delete(recent.keys().next().value!)
  recent.set(key, result)
  return result
}

/** The band between two X values, as [x, low, high]. */
export function fitBand({ ci }: FitResult, from: number, to: number, count = 48): [number, number, number][] {
  check(ci, 'a 95 % band needs 8 points or more')
  return Array.from({ length: count + 1 }, (_, i) => {
    const x = from + ((to - from) * i) / count
    return [x, ...lineInterval(ci, x)]
  })
}

function figures(v: number, digits = 3): string {
  if (v === 0) return '0'
  if (Math.abs(v) >= 1e4 || Math.abs(v) < 1e-3) {
    const [m, e] = v.toExponential(digits - 1).split('e')
    return `${m}×10^{${Number(e)}}`.replace('-', '−')
  }
  return Number(v.toPrecision(digits)).toFixed(Math.max(0, digits - 1 - Math.floor(Math.log10(Math.abs(v))))).replace('-', '−')
}
export const fitNames: Record<FitMethod, string> = { ols: 'OLS', deming: 'Deming', york: 'York', origin: 'OLS through the origin' }

/** Statements for the box, one for each entry. Spaces inside a statement do not break. */
export function fitText(fit: FitLayer, r: FitResult): string[] {
  const show = fit.show ?? fitStatistics
  const has = (s: FitStatistic) => show.includes(s)
  check(!fit.show?.includes('ci') || r.ci, 'a confidence interval needs 8 points or more')
  const through = fit.method === 'origin'
  // Both ends of an interval carry the decimals of the larger one.
  const range = ([a, b]: [number, number]) => {
    const top = Math.max(Math.abs(a), Math.abs(b))
    if (top >= 1e4 || top < 1e-2) return `${figures(a)} to ${figures(b)}`
    const places = Math.max(0, 2 - Math.floor(Math.log10(top)))
    return [a, b].map((v) => v.toFixed(places).replace(/^-(?=.*[1-9])/, '−').replace(/^-/, '')).join(' to ')
  }
  const lines = [
    has('method') && fitNames[fit.method] + (fit.method === 'deming' ? `, *{λ} = ${Number((fit.lambda ?? 1).toPrecision(4))}` : ''),
    has('equation') && `*{y} = ${figures(r.slope)}*{x}` + (through ? '' : ` ${r.intercept < 0 ? '−' : '+'} ${figures(Math.abs(r.intercept))}`),
    has('ci') && r.ci && `Slope 95 % CI ${range(r.ci.slope)}`,
    has('ci') && r.ci && !through && `Intercept 95 % CI ${range(r.ci.intercept)}`,
    has('r2') && Number.isFinite(r.r2) && `*{R}^{2} = ${r.r2.toFixed(r.r2 > 0.995 ? 4 : 2)}` + (through ? ' (uncentred)' : ''),
    has('rmse') && `RMSE = ${figures(r.rmse)}`,
    has('n') && `*{n} = ${r.n}`,
  ]
  return lines.filter((l): l is string => !!l).map((l) => l.replace(/ /g, '\u00a0'))
}
