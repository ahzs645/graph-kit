export interface AlignedScale {
  domain: readonly [number, number]
  ticks: readonly number[]
}
const STEPS = [1, 2, 2.5, 5, 10]

/** A range of exactly `intervals` equal round steps that covers the readings. Give a left and a right
 * axis the same number of intervals and the ticks of both stand on the same grid lines. */
export function alignedScale(
  [lo, hi]: readonly [number, number],
  intervals = 4,
  { minStep = 0 }: { minStep?: number } = {},
): AlignedScale {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) throw Error('Expected an ascending finite range')
  if (!Number.isInteger(intervals) || intervals < 2) throw Error('Expected two or more whole intervals')
  // A flat line still needs a scale to stand on, and none at zero stands on the floor of it.
  if (lo === hi) [lo, hi] = lo === 0 ? [0, 1] : [lo - 0.5, hi + 0.5]
  const smallest = Math.max((hi - lo) / intervals, minStep, Math.max(Math.abs(lo), Math.abs(hi), 1) * 1e-9)
  // Rounding the start down can push the top over, so a step or two more may be needed.
  for (let power = Math.floor(Math.log10(smallest)); ; power++) {
    for (const base of STEPS) {
      const step = base * 10 ** power
      if (step < smallest * (1 - 1e-9)) continue
      const first = Math.floor(lo / step + 1e-9)
      if ((first + intervals) * step < hi - step * 1e-9) continue
      // Whole multiples, rounded to the step's own decimals, never print 0.6000000000000001.
      const digits = Math.min(100, Math.max(0, 1 - power))
      const ticks = Array.from({ length: intervals + 1 }, (_, i) => Number(((first + i) * step).toFixed(digits)))
      return { domain: [ticks[0], ticks[intervals]], ticks }
    }
  }
}
