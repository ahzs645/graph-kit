import { check } from './report-core.js'
import type { Extent } from './analysis.js'

export interface PlotArea {
  left: number
  right: number
  top: number
  bottom: number
  domain: Extent
  /** X grows to the left. */
  reverse?: boolean
}

/** The location and marker share the exact SVG coordinates of the panel renderer. */
export function profileCursor(samples: readonly number[], plot: PlotArea) {
  check(
    samples.length > 0 && samples.every((x, i) => Number.isFinite(x) && (!i || x > samples[i - 1])),
    'stations must increase',
  )
  const {
    domain: [lo, hi],
    left,
    right,
    reverse,
  } = plot
  check(hi > lo && right > left, 'invalid profile extent')
  function nearest(x: number) {
    let start = 0,
      end = samples.length - 1
    while (start < end) {
      const mid = (start + end) >>> 1
      if (samples[mid] < x) start = mid + 1
      else end = mid
    }
    return start > 0 && x - samples[start - 1] <= samples[start] - x ? start - 1 : start
  }
  return {
    nearest,
    at: (sx: number) => nearest(reverse ? hi - ((sx - left) / (right - left)) * (hi - lo) : lo + ((sx - left) / (right - left)) * (hi - lo)),
    position: (x: number) => left + ((reverse ? hi - x : x - lo) / (hi - lo)) * (right - left),
    move(index: number, key: string) {
      const last = samples.length - 1
      // The arrows follow the page, whichever way the axis runs.
      if (reverse && (key === 'ArrowLeft' || key === 'ArrowRight')) key = key === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'
      switch (key) {
        case 'Home':
          return 0
        case 'End':
          return last
        case 'ArrowDown':
        case 'ArrowLeft':
          return Math.max(0, index - 1)
        case 'ArrowUp':
        case 'ArrowRight':
          return Math.min(last, index + 1)
        default:
          return undefined
      }
    },
  }
}
