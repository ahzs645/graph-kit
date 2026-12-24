/** Scales of colours for values and counts. */
import { check, label, number, record } from './report-core.js'

/** 25 evenly spaced colours of each palette, two digits a channel. Between them colours blend in RGB, within 4 of 255 of
 * the originals. Greys and blues start at 15 % of the original so that their light end shows on paper. */
const stops = {
  viridis: '440154471063481f70472d7b4439834046883b528b365d8d31688e2c728e287c8e24868e21918c1f9a8a20a48628ae8035b77948c16e5ec96275d05490d743addc30c8e020e5e419fde725',
  cividis: '002051002860062f6811366c1f3e6e2e456e3c4d6e4a556d575c6e62646f6d6c707674727f7c75888477918c789a9478a49d78afa675bbaf71c8b86bd5c164e2cb5ceed553f8df4bfdea45',
  greys: 'ebebebe5e5e5dededed7d7d7cfcfcfc7c7c7bebebeb5b5b5abababa0a0a09595958b8b8b8181817777776e6e6e6464645a5a5a4f4f4f4444443838382c2c2c2020201515150b0b0b000000',
  blues: 'd9e8f5d2e3f3cadff0c2daedb8d5eaadd0e6a1cae394c4df86bddc78b5d86badd55fa5d1539dcc4895c83d8cc33383be2a7ab92271b31a67ad135ea60e559d0b4c9209438608397908306b',
  rdbu: '67001f860b24a2192bb82d35c94843d86554e48268ef9d80f6b69afaccb4fbddcdf8e9e1f2efeee6eef2d5e7f0bfdceba6cfe389bfdb6bacd04f98c63a84bb2a71ae1d5c9a114680053061',
  puor: '2d004b3d11644e247b5f3d8f7259a08575af998ebfaca5cdbebadacecde4dcddece9e9eff3eeeaf9ebd9fce2bffdd5a0fcc57ff7b25dee9d3de08823d07513be630baa54089547077f3b08',
  brbg: '5430056b3e07824d0c985e15ad7224bf8939cea156dbb975e6cd94efddb0f3e8c9f4eedeeef1eae0efeccceae6b3e1db97d5cc79c5bb5bb2a83e9c9325877f12736a066057014e43003c30',
} as const
export type Palette = keyof typeof stops
/** All of them can be told apart by readers with colour vision deficiency. All but the two-sided ones also order in grey. */
export const palettes = Object.keys(stops) as Palette[]
/** Palettes with a light middle and two dark ends, for values on both sides of a chosen one. */
export const twoSided: readonly Palette[] = ['rdbu', 'puor', 'brbg']
const isTwoSided = (palette?: Palette) => !!palette && twoSided.includes(palette)

/** One scale for all the coloured points or cells of a chart, printed as a bar to the right of the plot. */
export interface ColorScale {
  /** Title of the bar. For cells the default is Count. */
  label?: string
  palette?: Palette
  reverse?: boolean
  scale?: 'log'
  /** Ends of the scale. Values past them take the end colour, and the bar gets a point there. */
  min?: number
  max?: number
  /** For a two-sided palette: the value of its light middle, 0 by default when the values lie on both sides of it. Equal
   * distances from it get colours of equal strength. */
  center?: number
  /** false leaves out the bar. */
  bar?: false
}

/** The colour at a share of a palette, from 0 to 1. */
export function paletteColor(name: Palette, share: number): string {
  const all = stops[name], n = all.length / 6 - 1
  const at = Math.max(0, Math.min(1, share)) * n, i = Math.min(n - 1, Math.floor(at))
  const channel = (j: number, k: number) => parseInt(all.slice(j * 6 + k * 2, j * 6 + k * 2 + 2), 16)
  return '#' + [0, 1, 2].map((k) => Math.round(channel(i, k) + (at - i) * (channel(i + 1, k) - channel(i, k))).toString(16).padStart(2, '0')).join('')
}

export function readColorScale(value: unknown): ColorScale {
  const raw = record(value), out: ColorScale = {}
  if (raw.label !== undefined) out.label = label(raw.label)
  if (raw.palette !== undefined) {
    check(palettes.includes(raw.palette as Palette), 'a palette is ' + palettes.join(', '))
    out.palette = raw.palette as Palette
  }
  if (raw.reverse !== undefined) {
    check(typeof raw.reverse === 'boolean', 'reverse is true or false')
    if (raw.reverse) out.reverse = true
  }
  if (raw.scale !== undefined && raw.scale !== 'linear') {
    check(raw.scale === 'log', 'a colour scale is linear or log')
    out.scale = 'log'
  }
  for (const key of ['min', 'max', 'center'] as const) {
    if (raw[key] === undefined) continue
    check(number(raw[key]), `the ${key} of a colour scale is a number`)
    check(!out.scale || (raw[key] as number) > 0, 'the values of a log colour scale are above zero')
    out[key] = raw[key] as number
  }
  check(out.min === undefined || out.max === undefined || out.min < out.max, 'a colour scale ends above its start')
  check(out.center === undefined || isTwoSided(out.palette), 'a middle value needs the palette ' + twoSided.join(', '))
  if (raw.bar === false) out.bar = false
  return out
}

/** The ends of a scale over values, and the colour of each value. */
export function colorScale(c: ColorScale, values: Iterable<number>, count = false) {
  const { palette = 'viridis' } = c, log = c.scale === 'log'
  let least = Infinity, most = -Infinity
  for (const v of values) {
    least = Math.min(least, v)
    most = Math.max(most, v)
  }
  check(least <= most, 'no values for the colour scale')
  check(!log || least > 0, 'a log colour scale needs values above zero')
  let lo = c.min ?? (count ? (log ? 1 : 0) : least), hi = c.max ?? (count ? Math.max(2, most) : most)
  if (lo === hi) {
    const by = log ? 0 : Math.abs(lo) * 0.05 || 1
    if (c.min === undefined) lo = log ? lo / 2 : lo - by
    if (c.max === undefined) hi = log ? hi * 2 : hi + by
  }
  check(hi > lo, 'a colour scale ends above its start')
  const to = log ? Math.log10 : (v: number) => v
  let from = to(lo), wide = to(hi) - from
  if (isTwoSided(palette)) {
    const zero = log ? 1 : 0, middle = c.center !== undefined ? to(c.center) : lo < zero && hi > zero ? to(zero) : from + wide / 2
    const half = Math.max(Math.abs(from - middle), Math.abs(to(hi) - middle))
    from = middle - half
    wide = 2 * half
  }
  const color = (v: number) => {
    const t = (to(Math.max(lo, Math.min(hi, v))) - from) / wide
    return paletteColor(palette, c.reverse ? 1 - t : t)
  }
  return { lo, hi, log, color, under: least < lo, over: most > hi }
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** Relative luminance, as WCAG defines it. */
const luminance = (hex: string) => channels(hex).reduce((sum, v, i) => {
  const c = v / 255
  return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
}, 0)
/** Black or white, whichever reads better on a colour. The better of the two always has a contrast above 4.5. */
export const textOn = (hex: string): string => ((luminance(hex) + 0.05) ** 2 > 1.05 * 0.05 ? '#000000' : '#ffffff')
/** A colour mixed with white, opaque, so that it prints the same in every file format. */
export const tint = (hex: string, share: number): string => '#' + channels(hex).map((v) => Math.round(255 - (255 - v) * share).toString(16).padStart(2, '0')).join('')
