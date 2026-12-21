import { bin, range, type Bin } from 'd3'
import { kde } from './stats.js'

/** Bin the indices so the host can select the source rows in any bar. */
export function binIndices(values: number[], domain: [number, number], count: number) {
  return bin<number, number>().value(i => values[i]).domain(domain).thresholds(count)(range(values.length))
}

/** Scale the KDE to the histogram's fraction or count per actual bin. */
export function histogramDensity(s: { values: number[]; bins: Bin<number, number>[] }, grid: number[], normalise: boolean, fallbackWidth: number) {
  const b0 = s.bins[0]
  const binWidth = b0 && b0.x1 !== undefined && b0.x0 !== undefined ? b0.x1 - b0.x0 : fallbackWidth
  const factor = binWidth * (normalise ? 1 : s.values.length)
  return kde(s.values, grid).map(d => d * factor)
}
