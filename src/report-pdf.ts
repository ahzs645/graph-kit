/** Write charts as a vector PDF at their printed size, without a library. It reads the SVG of the chart renderer
 * and nothing else: an element or attribute it does not know is an error, never a gap in the figure. */
import { readTrueType, type TrueType } from './pdf-font.js'
import { latinExtra, latinWidths, symbols } from './pdf-widths.js'
import { check } from './report-core.js'

export interface PdfFonts {
  /** TrueType files. Only the glyphs in use go into the PDF. */
  regular: Uint8Array
  /** A face left out is made from the regular one, thickened or slanted. */
  bold?: Uint8Array
  italic?: Uint8Array
  boldItalic?: Uint8Array
}
export interface PdfOptions {
  /** Embed these. Without them the PDF names Helvetica, Times or Courier, which every reader has but many journals refuse. */
  fonts?: PdfFonts
  title?: string
}

type Attributes = Record<string, string>
type Matrix = [number, number, number, number, number, number]
const known: Record<string, string[]> = {
  g: ['transform', 'role', 'aria-label'],
  rect: ['x', 'y', 'width', 'height'],
  line: ['x1', 'y1', 'x2', 'y2'],
  circle: ['cx', 'cy', 'r'],
  polygon: ['points'],
  polyline: ['points'],
  path: ['d', 'transform', 'aria-label'],
  text: ['x', 'y', 'transform'],
  tspan: ['dy', 'x'],
}
const inherited = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linejoin', 'stroke-linecap', 'fill-opacity', 'stroke-opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor']
const kappa = 0.5522847498
const say = (n: number) => {
  check(Number.isFinite(n), 'a chart has a coordinate that is not a number')
  return String(Math.round(n * 1000) / 1000)
}
const all = (...n: number[]) => n.map(say).join(' ')
const numbers = (text = '') => (text.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number)
const decode = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|amp|quot|apos));/gi, (_, d, h, n) => (n ? { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[n as string]! : String.fromCodePoint(d ? Number(d) : parseInt(h, 16))))

function matrixOf(text: string): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0]
  for (const [, kind, inside] of text.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = numbers(inside), turn = ((v[0] ?? 0) * Math.PI) / 180
    const n = ({ translate: [1, 0, 0, 1, v[0], v[1] ?? 0], scale: [v[0], 0, 0, v[1] ?? v[0], 0, 0], rotate: [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0], skewX: [1, 0, Math.tan(turn), 1, 0, 0] } as Record<string, number[]>)[kind]
    check(n && (kind !== 'rotate' || v.length === 1), `the PDF writer cannot draw the transform ${kind}`)
    const [a, b, c, d, e, f] = m, [p, q, r, s, t, u] = n
    m = [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f]
  }
  return m
}

/** Outline commands of an SVG path. */
function pathOf(d: string): string {
  const out: string[] = []
  let x = 0, y = 0, startX = 0, startY = 0
  for (const [, letter, rest] of d.matchAll(/([a-z])([^a-z]*(?:e[-+]?\d+[^a-z]*)*)/gi)) {
    const v = numbers(rest), kind = letter.toUpperCase(), relative = letter !== kind
    const size = ({ M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 } as Record<string, number>)[kind]
    check(size !== undefined && (size ? v.length && v.length % size === 0 : !v.length), `the PDF writer cannot draw the path command ${letter}`)
    if (kind === 'Z') {
      out.push('h')
      x = startX
      y = startY
      continue
    }
    for (let i = 0; i < v.length; i += size) {
      const [ox, oy] = relative ? [x, y] : [0, 0]
      const at = (k: number): [number, number] => [ox + v[i + k], oy + v[i + k + 1]]
      if (kind === 'M' || kind === 'L') {
        ;[x, y] = at(0)
        const first = kind === 'M' && !i
        if (first) [startX, startY] = [x, y]
        out.push(all(x, y) + (first ? ' m' : ' l'))
      } else if (kind === 'H' || kind === 'V') {
        if (kind === 'H') x = ox + v[i]
        else y = oy + v[i]
        out.push(all(x, y) + ' l')
      } else {
        const [ax, ay] = at(0), to = at(size - 2)
        // A curve with one handle, written with two.
        const [p, q] = kind === 'C' ? [[ax, ay], at(2)] : [[x + (2 / 3) * (ax - x), y + (2 / 3) * (ay - y)], [to[0] + (2 / 3) * (ax - to[0]), to[1] + (2 / 3) * (ay - to[1])]]
        ;[x, y] = to
        out.push(all(...p, ...q, x, y) + ' c')
      }
    }
  }
  return out.join('\n')
}

/** A face of the document: how to write a character with it, and how far that moves. */
interface Face {
  key: string
  used: Map<number, string>
  family?: string
  font?: TrueType
}
interface Glyph {
  face: Face
  code: number
  width: number
  /** The character it stands for, when that is another one. */
  actual?: string
}

class Faces {
  private made = new Map<string, Face>()
  private fonts?: Record<'regular' | 'bold' | 'italic' | 'boldItalic', TrueType | undefined>
  constructor(fonts?: PdfFonts) {
    if (!fonts) return
    check(fonts.regular instanceof Uint8Array, 'PDF fonts need the bytes of a regular face')
    const read = (b?: Uint8Array) => (b ? readTrueType(b) : undefined)
    this.fonts = { regular: read(fonts.regular), bold: read(fonts.bold), italic: read(fonts.italic), boldItalic: read(fonts.boldItalic) }
  }
  private face(name: string, font?: TrueType) {
    let face = this.made.get(name)
    if (!face) this.made.set(name, (face = { key: 'F' + (this.made.size + 1), used: new Map(), family: name, font }))
    return face
  }
  get list() {
    return [...this.made.values()]
  }
  /** What the face at hand cannot do itself. */
  missing(bold: boolean, italic: boolean) {
    const f = this.fonts
    if (!f) return { bold: false, italic: false }
    const both = bold && italic && !f.boldItalic
    return { bold: both ? !f.bold : bold && !italic && !f.bold, italic: both ? !!f.bold || !f.italic : italic && !bold && !f.italic }
  }
  glyph(char: string, family: string, bold: boolean, italic: boolean): Glyph {
    // The standard fonts are only sure to have an en dash, which is as long and as heavy as a minus sign.
    if (char === '−' && !this.fonts) return { ...this.glyph('–', family, bold, italic), actual: char }
    const code = char.codePointAt(0)!
    const keep = (face: Face, code: number, width: number) => {
      face.used.set(code, char)
      return { face, code, width }
    }
    const f = this.fonts
    if (f) {
      const pick = bold && italic ? (f.boldItalic ? 'boldItalic' : f.bold ? 'bold' : f.italic ? 'italic' : 'regular') : bold && f.bold ? 'bold' : italic && f.italic ? 'italic' : 'regular'
      const font = f[pick]!, id = font.glyph(code)
      if (!id && /\s/.test(char)) {
        char = ' '
        return keep(this.face(pick, font), font.glyph(32), font.width(font.glyph(32)))
      }
      check(id, `the PDF font has no “${char}”. Choose a font that does`)
      return keep(this.face(pick, font), id, font.width(id))
    }
    if (/\s/.test(char)) char = code === 0xa0 ? char : ' '
    // The micro sign and the Greek letter look alike, and only the first is in the text font.
    if (char === 'μ') char = 'µ'
    if (char === '‐' || char === '‑') char = '-'
    const extra = latinExtra.indexOf(char), own = char.codePointAt(0)!
    const byte = extra >= 0 && char !== '\0' ? 128 + extra : (own >= 32 && own < 127) || (own >= 160 && own < 256) ? own : 0
    if (byte) {
      const kind = /courier|mono/i.test(family) ? 'Courier' : /times|georgia|(^|[^-])\bserif/i.test(family) && !/arial|helvetica/i.test(family) ? 'Times' : 'Helvetica'
      const name = kind + (kind === 'Times' ? ['-Roman', '-Bold', '-Italic', '-BoldItalic'] : ['', '-Bold', '-Oblique', '-BoldOblique'])[Number(bold) + 2 * Number(italic)]
      const widths = kind === 'Courier' ? undefined : rows[kind === 'Times' ? (bold ? 'Times-Bold' : italic ? 'Times-Italic' : 'Times-Roman') : bold ? 'Helvetica-Bold' : 'Helvetica']
      return keep(this.face(name), byte, widths ? widths[byte - 32] : 600)
    }
    const symbol = signs.get(char)
    check(symbol, `the standard PDF fonts have no “${char}”. Pass a font that has it`)
    return keep(this.face('Symbol'), ...symbol!)
  }
}
const rows = Object.fromEntries(Object.entries(latinWidths).map(([k, v]) => [k, v.split(' ').map(Number)]))
const signs = new Map(symbols.map(([c, byte, width]) => [c, [byte, width] as [number, number]]))
const hex = (n: number, digits: number) => n.toString(16).padStart(digits, '0')
const utf16 = (text: string) => Array.from({ length: text.length }, (_, i) => hex(text.charCodeAt(i), 4)).join('')

interface Drawn { content: string; width: number; height: number; title: string }

function drawPage(svg: string, faces: Faces, alphas: Map<string, string>): Drawn {
  const root = /^\s*<svg\b([^>]*)>/.exec(svg)
  check(root, 'the PDF writer needs the SVG of a chart')
  const attributes = (text: string) => Object.fromEntries([...text.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => [k, decode(v)])) as Attributes
  const top = attributes(root![1]), box = numbers(top.viewBox)
  const px = [parseFloat(top.width), parseFloat(top.height)]
  const [left, up, w, h] = box.length === 4 ? box : [0, 0, ...px]
  const mm = Number(top['data-width-mm'])
  // One CSS pixel is 0.75 pt. A printed figure says its width.
  const width = mm > 0 ? (mm * 72) / 25.4 : px[0] * 0.75
  check(w > 0 && h > 0 && width > 0, 'the chart has no size')
  const k = width / w, height = h * k
  check(width <= 14400 && height <= 14400, 'a PDF page is at most 5 m wide and high')
  const out = [`${k.toFixed(6)} 0 0 ${(-k).toFixed(6)} ${all(-left * k, height + up * k)} cm`, '4 M']

  type Style = Record<string, string>
  let state: Record<string, string> = {}
  const set = (key: string, operator: string) => {
    if (state[key] === operator) return
    state[key] = operator
    out.push(operator)
  }
  const kept: Record<string, string>[] = []
  const save = (m: Matrix) => {
    kept.push({ ...state })
    out.push('q', m.slice(0, 4).map((n) => String(Number(n.toFixed(6)))).join(' ') + ' ' + all(m[4], m[5]) + ' cm')
  }
  const restore = () => {
    state = kept.pop()!
    out.push('Q')
  }
  const ink = (value: string, operator: string) => {
    const named = { white: '#ffffff', black: '#000000' }[value] ?? value
    const full = /^#[\da-f]{3}$/i.test(named) ? '#' + [...named.slice(1)].map((c) => c + c).join('') : named
    check(/^#[\da-f]{6}$/i.test(full), `the PDF writer cannot draw the colour ${value}`)
    set(operator, [1, 3, 5].map((i) => String(Math.round((parseInt(full.slice(i, i + 2), 16) / 255) * 10000) / 10000)).join(' ') + ' ' + operator)
  }
  const opacity = (fill: number, stroke: number) => {
    const key = all(fill, stroke)
    if (key === '1 1' && !state.alpha) return
    if (!alphas.has(key)) alphas.set(key, 'A' + (alphas.size + 1))
    set('alpha', `/${alphas.get(key)} gs`)
  }
  const paint = (path: string, s: Style, open = false) => {
    const filled = !open && s.fill !== 'none' && Number(s['fill-opacity'] ?? 1) > 0
    const lined = !!s.stroke && s.stroke !== 'none' && Number(s['stroke-width'] ?? 1) > 0
    if (!path || !(filled || lined)) return
    if (filled) ink(s.fill ?? '#000000', 'rg')
    if (lined) {
      ink(s.stroke, 'RG')
      set('w', say(Number(s['stroke-width'] ?? 1)) + ' w')
      set('J', Math.max(0, ['butt', 'round', 'square'].indexOf(s['stroke-linecap'] ?? 'butt')) + ' J')
      set('j', Math.max(0, ['miter', 'round', 'bevel'].indexOf(s['stroke-linejoin'] ?? 'miter')) + ' j')
      const dash = numbers(s['stroke-dasharray'])
      set('d', `[${dash.some((n) => n > 0) ? dash.map(say).join(' ') : ''}] 0 d`)
    }
    opacity(Number(s['fill-opacity'] ?? 1), Number(s['stroke-opacity'] ?? 1))
    out.push(path, filled && lined ? 'B' : filled ? 'f' : 'S')
  }
  const write = (pieces: { text: string; style: Style; dy: number; x?: number }[], a: Attributes, base: Style) => {
    let y = Number(a.y ?? 0), at = 0
    const start = Number(a.x ?? 0)
    const marks: { glyph: Glyph; at: number; y: number; size: number; style: Style }[] = []
    for (const { text, style, dy } of pieces) {
      const size = parseFloat(style['font-size'] ?? '16'), bold = /bold|[6-9]00/.test(style['font-weight'] ?? ''), italic = /italic|oblique/.test(style['font-style'] ?? '')
      y += dy
      for (const char of text) {
        const glyph = faces.glyph(char, style['font-family'] ?? '', bold, italic)
        marks.push({ glyph, at, y, size, style })
        at += (glyph.width * size) / 1000
      }
    }
    const from = start - (base['text-anchor'] === 'middle' ? at / 2 : base['text-anchor'] === 'end' ? at : 0)
    out.push('BT')
    for (let i = 0; i < marks.length; ) {
      const { glyph: { face, actual }, size, style, y, at } = marks[i]
      let codes = ''
      for (; i < marks.length && marks[i].glyph.face === face && marks[i].style === style && marks[i].glyph.actual === actual; i++) codes += hex(marks[i].glyph.code, face.font ? 4 : 2)
      const made = faces.missing(/bold|[6-9]00/.test(style['font-weight'] ?? ''), /italic|oblique/.test(style['font-style'] ?? ''))
      // Symbol has one face, so it slants with the words around it.
      const slant = made.italic || (face.family === 'Symbol' && style['font-style'] === 'italic')
      ink(style.fill ?? '#000000', 'rg')
      opacity(Number(style['fill-opacity'] ?? 1), 1)
      set('Tr', made.bold ? '2 Tr' : '0 Tr')
      if (made.bold) {
        ink(style.fill ?? '#000000', 'RG')
        set('w', say(size * 0.03) + ' w')
        set('d', '[] 0 d')
      }
      set('Tf', `/${face.key} ${say(size)} Tf`)
      if (actual) out.push(`/Span << /ActualText <feff${utf16(actual)}> >> BDC`)
      out.push(`1 0 ${slant ? '0.2126' : '0'} -1 ${all(from + at, y)} Tm <${codes}> Tj`)
      if (actual) out.push('EMC')
    }
    out.push('ET')
  }

  const styles: { style: Style; moved: boolean; tag: string }[] = [{ style: {}, moved: false, tag: 'svg' }]
  let text: { pieces: { text: string; style: Style; dy: number }[]; a: Attributes; style: Style; moved: boolean; dy: number } | undefined
  let skip = '', title = ''
  const token = /<(\/?)([\w:-]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/gy
  token.lastIndex = root![0].length
  for (let m = token.exec(svg); m; m = token.exec(svg)) {
    const [, close, tag, rest, empty, words] = m
    const { style: outer } = styles[styles.length - 1]
    if (words !== undefined) {
      if (skip === 'title') title += decode(words)
      if (text && !skip && words) {
        text.pieces.push({ text: decode(words).replace(/[\t\r\n]+/g, ' '), style: outer, dy: text.dy })
        text.dy = 0
      }
      continue
    }
    if (skip) {
      if (close && tag === skip) skip = ''
      continue
    }
    if (close) {
      if (tag === 'svg') return { content: out.join('\n'), width, height, title: title.trim() }
      const last = styles.pop()!
      check(last.tag === tag, 'the chart SVG has mismatched tags')
      if (tag === 'text' && text) {
        write(text.pieces, text.a, text.style)
        text = undefined
      }
      if (last.moved) restore()
      continue
    }
    if (tag === 'title' || tag === 'desc') {
      if (!empty) skip = tag
      continue
    }
    check(Object.hasOwn(known, tag), `the PDF writer cannot draw the SVG element ${tag}`)
    const a = attributes(rest)
    for (const key of Object.keys(a)) check(inherited.includes(key) || known[tag].includes(key), `the PDF writer cannot draw the SVG attribute ${key} of ${tag}`)
    const style: Style = { ...outer }
    for (const key of inherited) if (a[key] !== undefined) style[key] = a[key]
    const moved = a.transform !== undefined
    if (moved) save(matrixOf(a.transform))
    const n = (key: string, whole = 0) => (a[key]?.endsWith('%') ? (parseFloat(a[key]) / 100) * whole : Number(a[key] ?? 0))
    if (tag === 'rect') {
      const [rw, rh] = [n('width', w), n('height', h)]
      if (rw > 0 && rh > 0) paint(all(n('x', w), n('y', h), rw, rh) + ' re', style)
    } else if (tag === 'line') paint(`${all(n('x1'), n('y1'))} m\n${all(n('x2'), n('y2'))} l`, style, true)
    else if (tag === 'circle') {
      const [x, y, r] = [n('cx'), n('cy'), n('r')], c = r * kappa
      if (r > 0) paint([all(x + r, y) + ' m', all(x + r, y + c, x + c, y + r, x, y + r) + ' c', all(x - c, y + r, x - r, y + c, x - r, y) + ' c', all(x - r, y - c, x - c, y - r, x, y - r) + ' c', all(x + c, y - r, x + r, y - c, x + r, y) + ' c', 'h'].join('\n'), style)
    } else if (tag === 'polygon' || tag === 'polyline') {
      const v = numbers(a.points)
      const steps = Array.from({ length: v.length >> 1 }, (_, i) => all(v[2 * i], v[2 * i + 1]) + (i ? ' l' : ' m'))
      paint(steps.join('\n') + (tag === 'polygon' && steps.length ? '\nh' : ''), style)
    } else if (tag === 'path') paint(pathOf(a.d ?? ''), style)
    else if (tag === 'text') text = { pieces: [], a, style, moved, dy: 0 }
    else if (tag === 'tspan') {
      check(text && a.x === undefined, 'the PDF writer cannot place this text')
      text!.dy += n('dy')
    }
    if (!empty) styles.push({ style, moved, tag })
    else if (moved) restore()
  }
  throw new Error('GraphKit: the chart SVG is cut short or not from the chart renderer')
}

// Made when needed, since some test environments have none.
const encode = (text: string) => new TextEncoder().encode(text)
async function deflate(bytes: Uint8Array): Promise<Uint8Array | undefined> {
  if (typeof CompressionStream === 'undefined') return undefined
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** One page for each chart, exactly as large as the chart prints. Pass only SVG from the chart renderer. */
export async function svgToPdf(svg: string | readonly string[], options: PdfOptions = {}): Promise<Uint8Array> {
  const sources = typeof svg === 'string' ? [svg] : svg
  check(sources.length > 0 && sources.length <= 500, 'a PDF has 1 to 500 charts')
  const faces = new Faces(options.fonts), alphas = new Map<string, string>()
  const pages = sources.map((s) => drawPage(s, faces, alphas))
  const objects: (Uint8Array | string)[][] = []
  const add = (...parts: (Uint8Array | string)[]) => objects.push(parts)
  const stream = async (bytes: Uint8Array, more = '') => {
    const small = await deflate(bytes), data = small ?? bytes
    return add(`<< /Length ${data.length}${small ? ' /Filter /FlateDecode' : ''}${more} >>\nstream\n`, data, '\nendstream')
  }
  // Object 1 is the catalogue, 2 the page tree and 3 the resources they share.
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('')
  add('')
  const refs: string[] = []
  for (const f of faces.list) {
    const codes = [...f.used.keys()].sort((a, b) => a - b)
    if (!f.font) {
      refs.push(`/${f.key} ${add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f.family}${f.family === 'Symbol' ? '' : ' /Encoding /WinAnsiEncoding'} >>`)} 0 R`)
      continue
    }
    const { font } = f
    let sum = 7
    for (const c of codes) sum = (sum * 31 + c) % 308915776
    const tag = Array.from({ length: 6 }, (_, i) => String.fromCharCode(65 + (Math.floor(sum / 26 ** i) % 26))).join('')
    const name = tag + '+' + font.name, cut = font.subset(codes)
    const file = await stream(cut, ` /Length1 ${cut.length}`)
    const about = add(`<< /Type /FontDescriptor /FontName /${name} /Flags ${font.italicAngle ? 68 : 4} /FontBBox [${font.box.join(' ')}] /ItalicAngle ${font.italicAngle} /Ascent ${font.ascent} /Descent ${font.descent} /CapHeight ${font.capHeight} /StemV 80 /FontFile2 ${file} 0 R >>`)
    const child = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${about} 0 R /CIDToGIDMap /Identity /W [${codes.map((c) => `${c} [${font.width(c)}]`).join(' ')}] >>`)
    // Lets a reader search and copy the text.
    const lines = codes.map((c) => `<${hex(c, 4)}> <${utf16(f.used.get(c)!)}>`), blocks: string[] = []
    for (let i = 0; i < lines.length; i += 100) blocks.push(`${Math.min(100, lines.length - i)} beginbfchar\n${lines.slice(i, i + 100).join('\n')}\nendbfchar`)
    const text = await stream(encode(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`))
    refs.push(`/${f.key} ${add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${child} 0 R] /ToUnicode ${text} 0 R >>`)} 0 R`)
  }
  objects[2] = [`<< /Font << ${refs.join(' ')} >> /ExtGState << ${[...alphas].map(([key, name]) => `/${name} << /ca ${key.split(' ')[0]} /CA ${key.split(' ')[1]} >>`).join(' ')} >> >>`]
  const kids: number[] = []
  for (const p of pages) {
    const content = await stream(encode(p.content))
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${all(p.width, p.height)}] /Resources 3 0 R /Contents ${content} 0 R >>`))
  }
  objects[1] = [`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((n) => n + ' 0 R').join(' ')}] >>`]
  const title = options.title ?? pages[0].title
  const info = add(`<< /Producer (GraphKit)${title ? ` /Title <feff${utf16(title)}>` : ''} >>`)

  const chunks: Uint8Array[] = []
  let length = 0
  const put = (part: Uint8Array | string) => {
    const bytes = typeof part === 'string' ? encode(part) : part
    chunks.push(bytes)
    length += bytes.length
  }
  put('%PDF-1.7\n')
  put(new Uint8Array([37, 226, 227, 207, 211, 10]))
  const places = objects.map((parts, i) => {
    const at = length
    put(`${i + 1} 0 obj\n`)
    parts.forEach(put)
    put('\nendobj\n')
    return at
  })
  const table = length
  put(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`)
  const file = new Uint8Array(length)
  let at = 0
  for (const c of chunks) {
    file.set(c, at)
    at += c.length
  }
  return file
}
