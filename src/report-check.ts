/** Problems of a figure that show at its printed size, found from the marks as they are drawn. */
import type { Entry } from './print-layout.js'
import type { TextMark } from './print-pen.js'
import { plainText } from './rich-text.js'

export const checkRules = ['example', 'text-size', 'text-squeezed', 'line-width', 'overlap', 'cut', 'outside', 'error-bars', 'unequal-axes', 'axis-title', 'unit', 'legend', 'colour-blind', 'grey', 'faint', 'crowded', 'split', 'few-readings', 'whiskers', 'size'] as const
export type CheckRule = (typeof checkRules)[number]
export interface Finding {
  rule: CheckRule
  /** A problem is likely to be sent back or misread. Advice may have a good reason against it. */
  level: 'problem' | 'advice'
  message: string
  /** '(b)' or 'panel 2' in a grid. */
  panel?: string
}
export interface CheckOptions {
  /** Smallest text in points, 6 by default. Journals ask for 5 to 8. */
  minFontPt?: number
  /** Thinnest line in points, 0.5 by default. */
  minLinePt?: number
  /** Column widths of the journal in millimetres. A figure should have one of them. */
  widthsMm?: readonly number[]
}

type Rgb = [number, number, number]
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Rgb
/** Colour vision deficiencies at full strength, applied to linear RGB (Machado, Oliveira and Fernandes, 2009). */
const sights: Record<string, number[][]> = {
  'red-blind (protan)': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  'green-blind (deutan)': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  'blue-blind (tritan)': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}
const seen = (c: Rgb, m: number[][]) => m.map((row) => Math.max(0, Math.min(1, row[0] * c[0] + row[1] * c[1] + row[2] * c[2]))) as Rgb
/** CIE L*a*b* under D65. */
export function lab([r, g, b]: Rgb): Rgb {
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116)
  const [x, y, z] = [(0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, 0.2126729 * r + 0.7151522 * g + 0.072175 * b, (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883].map(f)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
const apart = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** How far apart two colours are to each kind of sight, in L*a*b* units, and in lightness alone. */
export function colourDistances(a: string, b: string) {
  const [p, q] = [rgb(a), rgb(b)]
  return { usual: apart(lab(p), lab(q)), blind: Object.entries(sights).map(([name, m]) => ({ name, distance: apart(lab(seen(p, m)), lab(seen(q, m))) })), grey: Math.abs(lab(p)[0] - lab(q)[0]) }
}
export const lightness = (hex: string) => lab(rgb(hex))[0]

const quote = (text: string) => '“' + plainText(text) + '”'
const some = (names: string[], most = 3) => names.slice(0, most).map(quote).join(', ') + (names.length > most ? ` and ${names.length - most} more` : '')

/** Entries of one plot that only colour tells apart, and entries too light for paper. */
export function colourFindings(entries: readonly Entry[]): Finding[] {
  const out: Finding[] = []
  const marks = (e: Entry) => (e.mark === 'dot' || e.dots ? (e.shape ?? 'circle') + (e.open ? ' open' : '') : '')
  const look = (e: Entry) => (e.mark === 'bar' || e.mark === 'fill' ? e.mark + (e.hatch ?? '') : [e.mark, e.mark === 'line' ? (e.dash ?? '') : '', marks(e)].join('/'))
  const alike = (a: Entry, b: Entry) => look(a) === look(b)
  const same: string[] = [], grey: string[] = []
  const blind = new Map<string, string[]>()
  entries.forEach((a, i) => entries.slice(i + 1).forEach((b) => {
    if (!alike(a, b)) return
    const pair = quote(a.label) + ' and ' + quote(b.label)
    const d = colourDistances(a.color, b.color)
    if (d.usual < 12) return void same.push(pair)
    const bad = d.blind.filter((v) => v.distance < 12)
    for (const { name } of bad) blind.set(name, [...(blind.get(name) ?? []), pair])
    if (d.grey < 8) grey.push(pair)
  }))
  const list = (pairs: string[]) => pairs.slice(0, 3).join(', ') + (pairs.length > 3 ? ` and ${pairs.length - 3} more pairs` : '')
  const fix = 'Give them different markers or dashes, or colours of different lightness.'
  if (same.length) out.push({ rule: 'colour-blind', level: 'problem', message: `Nothing tells ${list(same)} apart. ${fix}` })
  for (const [name, pairs] of blind) out.push({ rule: 'colour-blind', level: 'problem', message: `${list(pairs)} look alike to ${name} readers. ${fix}` })
  if (grey.length) out.push({ rule: 'grey', level: 'advice', message: `${list(grey)} look alike printed in grey. ${fix}` })
  const faint = entries.filter((e) => (e.mark === 'line' || e.mark === 'dot') && lightness(e.color) > 85).map((e) => e.label)
  if (faint.length) out.push({ rule: 'faint', level: 'advice', message: `${some(faint)} ${faint.length > 1 ? 'are' : 'is'} too light to see well on white paper. Choose a darker colour.` })
  return out
}

/** Corners of a text on the page. */
function outline(t: TextMark) {
  const left = t.anchor === 'start' ? 0 : t.anchor === 'end' ? -t.width : -t.width / 2
  const [a, b, c, d] = [left, left + t.width, -0.72 * t.size, (/[gjpqy,;()[\]_µ]/.test(t.value) ? 0.2 : 0) * t.size]
  return t.angle ? { left: t.x + c, right: t.x + d, top: t.y - b, bottom: t.y - a } : { left: t.x + a, right: t.x + b, top: t.y + c, bottom: t.y + d }
}

/** Findings from the texts and lines of a page. */
export function pageFindings(texts: readonly TextMark[], thin: number, width: number, height: number, { minFontPt = 6, minLinePt = 0.5 }: CheckOptions, sized = true): Finding[] {
  const out: Finding[] = []
  const short = (n: number) => Number(n.toPrecision(3))
  const small = texts.filter((t) => t.size < minFontPt - 1e-6).sort((a, b) => a.size - b.size)
  if (sized && small.length) out.push({ rule: 'text-size', level: 'problem', message: `${small.length} ${small.length > 1 ? 'texts print' : 'text prints'} below ${minFontPt} pt, the smallest at ${short(small[0].size)} pt: ${some([...new Set(small.map((t) => t.value))])}. Set a larger text size.` })
  const tight = texts.filter((t) => t.squeeze < 0.9).sort((a, b) => a.squeeze - b.squeeze)
  if (tight.length) out.push({ rule: 'text-squeezed', level: 'problem', message: `${some([...new Set(tight.map((t) => t.value))])} ${tight.length > 1 ? 'are' : 'is'} squeezed to fit, to ${Math.round(tight[0].squeeze * 100)} % of the width at worst. Shorten the text or widen the figure.` })
  if (sized && thin < minLinePt - 1e-6) out.push({ rule: 'line-width', level: 'problem', message: `The thinnest line is ${short(thin)} pt, below ${minLinePt} pt, and may not print. Set a greater line width.` })
  const boxes = texts.map((t) => ({ t, ...outline(t) })).sort((a, b) => a.left - b.left)
  const off = boxes.filter((b) => b.left < -0.3 || b.top < -0.3 || b.right > width + 0.3 || b.bottom > height + 0.3).map((b) => b.t.value)
  if (off.length) out.push({ rule: 'cut', level: 'problem', message: `${some([...new Set(off)])} ${off.length > 1 ? 'reach' : 'reaches'} past the edge of the page. Shorten the text or widen the figure.` })
  const over: string[] = []
  const slack = 0.6
  boxes.forEach((a, i) => {
    for (let j = i + 1; j < boxes.length && boxes[j].left < a.right - slack; j++) {
      const b = boxes[j]
      if (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack && Math.min(a.right, b.right) - b.left > slack) over.push(quote(a.t.value) + ' and ' + quote(b.t.value))
    }
  })
  if (over.length) out.push({ rule: 'overlap', level: 'problem', message: `Texts overlap: ${over.slice(0, 3).join(', ')}${over.length > 3 ? ` and ${over.length - 3} more pairs` : ''}. Move or shorten one, or widen the figure.` })
  return out
}

/** Every finding once, problems first. */
export function sortFindings(findings: readonly Finding[]): Finding[] {
  const once = new Map(findings.map((f) => [[f.rule, f.panel, f.message].join('\n'), f]))
  return [...once.values()].sort((a, b) => Number(a.level === 'advice') - Number(b.level === 'advice') || checkRules.indexOf(a.rule) - checkRules.indexOf(b.rule))
}
