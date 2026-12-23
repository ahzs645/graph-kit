/** Text for printed figures: measured without a browser, wrapped by word. */
import { check, color, escape, outlinedLabel, type ReportFont } from './report-core.js'

export type Anchor = 'start' | 'middle' | 'end'

// Advance widths of Helvetica and Arial from space to ~, in thousandths of the type size.
const widths = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
const others: Record<string, number> = { '\u00a0': 278, '−': 584, '×': 584, '±': 584, '·': 278, '°': 400, '²': 333, '³': 333, '¹': 333 }

/** Type for one figure. Every length is in points. */
export interface Type {
  size: number
  family: string
  font?: ReportFont
}

function width(value: string, size: number, type: Type, bold = false): number {
  if (!value) return 0
  if (type.font) return value.trim() ? type.font.measure(value, size) : value.length * size * 0.28
  if (/courier|mono/i.test(type.family)) return [...value].length * size * 0.6
  let sum = 0
  for (const c of value) {
    const code = c.codePointAt(0)!
    sum += widths[code - 32] ?? others[c] ?? (code > 0x2e80 ? 1000 : 600)
  }
  return (sum / 1000) * size * (bold ? 1.07 : 1)
}

export const textWidth = (value: string, type: Type, size = type.size, bold = false) => width(value, size, type, bold)

/** Break between words, but never at a no-break space. A word wider than the room stays whole. */
export function wrapText(value: string, room: number, type: Type, size = type.size, most = Infinity): string[] {
  const lines = ['']
  for (const word of value.replace(/ (?=%)/g, '\u00a0').split(/[ \t\n\u2009]+/).filter(Boolean)) {
    const last = lines[lines.length - 1]
    if (last && lines.length < most && textWidth(last + ' ' + word, type, size) > room) lines.push(word)
    else lines[lines.length - 1] = last ? last + ' ' + word : word
  }
  return lines
}

const place = (n: number) => String(Math.round(n * 100) / 100)

/** One line of text at its baseline. It is condensed only when it is wider than the room. */
export function drawText(
  type: Type,
  value: string,
  x: number,
  y: number,
  { size = type.size, anchor = 'middle' as Anchor, fill = '#000000', bold = false, angle = 0, room = Infinity } = {},
): string {
  if (!value.trim()) return ''
  check(room > 0, 'no room for a label')
  color(fill)
  const natural = textWidth(value, type, size, bold)
  const squeeze = Math.min(1, room / natural)
  const at = `translate(${place(x)} ${place(y)})` + (angle ? ` rotate(${place(angle)})` : '') + (squeeze < 1 ? ` scale(${squeeze.toFixed(3)} 1)` : '')
  if (type.font) return `<g transform="${at}">` + outlinedLabel(type.font, value, size, 0, 0, fill, Infinity, false, anchor) + '</g>'
  return `<text transform="${at}" font-size="${place(size)}" text-anchor="${anchor}" fill="${fill}"${bold ? ' font-weight="bold"' : ''}>${escape(value)}</text>`
}
