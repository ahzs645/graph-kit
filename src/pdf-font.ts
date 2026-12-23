/** Read a TrueType font and cut it down to the glyphs a PDF uses. */
import { check } from './report-core.js'

export interface TrueType {
  name: string
  /** Glyph number of a character, 0 when the font has none. */
  glyph: (code: number) => number
  /** Advance width of a glyph in thousandths of the type size. */
  width: (glyph: number) => number
  ascent: number
  descent: number
  capHeight: number
  italicAngle: number
  box: number[]
  /** The font with the outlines of these glyphs only. Glyph numbers stay the same. */
  subset: (used: Iterable<number>) => Uint8Array
}

export function readTrueType(bytes: Uint8Array): TrueType {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const wrong = 'a PDF font is a TrueType file (.ttf) with its outlines'
  check(bytes.length > 12 && [0x00010000, 0x74727565].includes(data.getUint32(0)), wrong)
  const tables = new Map<string, { at: number; length: number }>()
  for (let i = 0; i < data.getUint16(4); i++) {
    const at = 12 + i * 16
    check(at + 16 <= bytes.length, wrong)
    const entry = { at: data.getUint32(at + 8), length: data.getUint32(at + 12) }
    check(entry.at + entry.length <= bytes.length, 'the font file is cut short')
    tables.set(String.fromCharCode(...bytes.subarray(at, at + 4)), entry)
  }
  const table = (tag: string) => {
    const t = tables.get(tag)
    check(t, wrong)
    return t!
  }
  const u16 = (at: number) => data.getUint16(at), i16 = (at: number) => data.getInt16(at)
  const head = table('head').at, hhea = table('hhea').at, hmtx = table('hmtx').at, glyf = table('glyf'), loca = table('loca')
  const units = u16(head + 18), long = i16(head + 50) === 1, count = u16(table('maxp').at + 4), measured = u16(hhea + 34)
  const milli = (n: number) => Math.round((n * 1000) / units)
  const os2 = tables.get('OS/2')?.at
  check(os2 === undefined || !(u16(os2 + 8) & 2), 'the licence bits of this font forbid embedding it in a file')

  const cmap = table('cmap').at
  let map: { at: number; format: number } | undefined
  for (let i = 0; i < u16(cmap + 2); i++) {
    const at = cmap + 4 + i * 8, platform = u16(at), sub = cmap + data.getUint32(at + 4), format = u16(sub)
    if ((platform === 0 || (platform === 3 && [1, 10].includes(u16(at + 2)))) && (format === 12 || (format === 4 && map?.format !== 12))) map = { at: sub, format }
  }
  check(map, 'the font has no Unicode character map')
  const { at: sub, format } = map!
  const glyph = (code: number) => {
    if (format === 12) {
      for (let i = 0, at = sub + 16; i < data.getUint32(sub + 12); i++, at += 12)
        if (code >= data.getUint32(at) && code <= data.getUint32(at + 4)) return data.getUint32(at + 8) + code - data.getUint32(at)
      return 0
    }
    const wide = u16(sub + 6)
    for (let i = 0; i < wide; i += 2) {
      if (code > u16(sub + 14 + i)) continue
      const from = u16(sub + 16 + wide + i), delta = u16(sub + 16 + 2 * wide + i), at = sub + 16 + 3 * wide + i, range = u16(at)
      if (code < from) return 0
      const found = range ? u16(at + range + 2 * (code - from)) : code
      return found ? (found + delta) & 0xffff : 0
    }
    return 0
  }
  const place = (g: number) => (long ? data.getUint32(loca.at + 4 * g) : 2 * u16(loca.at + 2 * g))
  const outline = (g: number): [number, number] => [glyf.at + place(g), glyf.at + place(g + 1)]
  let name = 'Font'
  const names = tables.get('name')?.at
  if (names !== undefined)
    for (let i = 0; i < u16(names + 2); i++) {
      const at = names + 6 + i * 12
      if (u16(at + 6) !== 6) continue
      const from = names + u16(names + 4) + u16(at + 10)
      const text = String.fromCharCode(...bytes.subarray(from, from + u16(at + 8))).replace(/[^\w-]/g, '')
      if (text) name = text.slice(0, 60)
    }
  return {
    name, glyph,
    width: (g) => milli(u16(hmtx + 4 * Math.min(g, measured - 1))),
    ascent: milli(i16(hhea + 4)), descent: milli(i16(hhea + 6)),
    capHeight: os2 !== undefined && u16(os2) >= 2 ? milli(i16(os2 + 88)) : 700,
    italicAngle: tables.has('post') ? i16(table('post').at + 4) : 0,
    box: [36, 38, 40, 42].map((k) => milli(i16(head + k))),
    subset(used) {
      const keep = new Set([0, ...used])
      // An accented letter names the glyphs it is built from.
      for (const g of keep) {
        check(g < count, 'the font names a glyph it does not have')
        const [from, to] = outline(g)
        if (to <= from || i16(from) >= 0) continue
        for (let at = from + 10, more = true; more; ) {
          const flags = u16(at)
          keep.add(u16(at + 2))
          at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0)
          more = !!(flags & 0x20)
        }
      }
      const pieces: Uint8Array[] = [], places = new DataView(new ArrayBuffer(4 * (count + 1)))
      let length = 0
      for (let g = 0; g < count; g++) {
        places.setUint32(4 * g, length)
        if (!keep.has(g)) continue
        const piece = bytes.subarray(...outline(g))
        pieces.push(piece)
        length += piece.length
      }
      places.setUint32(4 * count, length)
      const shapes = new Uint8Array(length)
      let at = 0
      for (const piece of pieces) {
        shapes.set(piece, at)
        at += piece.length
      }
      const header = bytes.slice(head, head + table('head').length)
      new DataView(header.buffer).setInt16(50, 1)
      const parts = ['cvt ', 'fpgm', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'prep'].flatMap((tag): [string, Uint8Array][] => {
        if (tag === 'glyf') return [[tag, shapes]]
        if (tag === 'loca') return [[tag, new Uint8Array(places.buffer)]]
        if (tag === 'head') return [[tag, header]]
        const t = tables.get(tag)
        return t ? [[tag, bytes.subarray(t.at, t.at + t.length)]] : []
      })
      return assemble(parts)
    },
  }
}

function assemble(parts: [string, Uint8Array][]) {
  const padded = (n: number) => (n + 3) & ~3
  const start = 12 + 16 * parts.length
  const out = new Uint8Array(start + parts.reduce((n, [, b]) => n + padded(b.length), 0)), view = new DataView(out.buffer)
  const power = Math.floor(Math.log2(parts.length))
  view.setUint32(0, 0x00010000)
  view.setUint16(4, parts.length)
  view.setUint16(6, 16 * 2 ** power)
  view.setUint16(8, power)
  view.setUint16(10, 16 * (parts.length - 2 ** power))
  let at = start
  parts.forEach(([tag, b], i) => {
    out.set(b, at)
    let sum = 0
    for (let k = at; k < at + padded(b.length); k += 4) sum = (sum + view.getUint32(k)) >>> 0
    const entry = 12 + 16 * i
    for (let k = 0; k < 4; k++) out[entry + k] = tag.charCodeAt(k)
    view.setUint32(entry + 4, sum)
    view.setUint32(entry + 8, at)
    view.setUint32(entry + 12, b.length)
    at += padded(b.length)
  })
  return out
}
