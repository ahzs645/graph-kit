/** Style, shapes and text of printed figures. One point is one SVG unit. */
import type { Finding } from './report-check.js'
import type { AnalysisFigure, Extent } from './analysis.js'
import { gridWidthMm, publicationValue, type Publication, type PublicationLegend } from './publication.js'
import { clippedPath, type MarkerShape, type Point } from './report-core.js'
import { hatchPath, type Hatch } from './print-hatch.js'
import { tint } from './report-color.js'
import type { DistributionChart } from './report-distribution.js'
import { drawText, textWidth, type Anchor, type Type } from './report-text.js'
import type { XYChart } from './report-xy.js'

export type Source = XYChart | DistributionChart | AnalysisFigure
export interface Box {
  left: number
  right: number
  top: number
  bottom: number
  x: (v: number) => number
  y: (v: number) => number
  /** On the right axis, or as Y without one. */
  y2: (v: number) => number
}
export const pt = (mm: number) => (mm * 72) / 25.4
export const place = (n: number) => String(Math.round(n * 100) / 100)
export const tidy = (n: number) => Number(n.toPrecision(12))
export const paper = '#ffffff'

export function styleOf(figure: Source, p: Publication) {
  const get = <K extends keyof Publication>(key: K) => publicationValue(p, key)
  const xy = figure.kind === 'xy' || figure.kind === 'distribution' ? figure.options : undefined
  const journal = p.preset === 'journal'
  const screenFont = figure.kind === 'distribution' ? 'Times New Roman, Times, serif' : 'Arial, sans-serif'
  const line = get('lineWidthPt') as number
  const size = p.fontSizePt ?? (journal ? 8 : (xy?.tickLabelSize ?? 14) * 0.75)
  const paged = figure.kind === 'grid' ? (p.widthMm ?? gridWidthMm) : p.widthMm || journal ? (get('widthMm') as number) : undefined
  return {
    width: paged ? pt(paged) : (xy?.width ?? 1100) * 0.75,
    height: p.heightMm === undefined ? undefined : pt(p.heightMm),
    size,
    titleSize: p.fontSizePt ?? (journal ? 8 : (xy?.axisTitleSize ?? 16) * 0.75),
    family: (get('fontFamily') as string | null) ?? screenFont,
    line,
    rule: Math.max(0.5, line * 0.6),
    marker: get('markerSizePt') as number,
    frame: get('frame')!,
    ticks: get('ticks')!,
    minor: get('minorTicks')!,
    legend: get('legend') as PublicationLegend | null,
    ink: journal ? '#000000' : (xy?.axisColor ?? '#1a1a19'),
    faint: '#d9dcdf',
    title: get('showTitle')!,
    /** The legend is printed once for several panels. */
    shared: false,
  }
}
export type Style = ReturnType<typeof styleOf>
export interface TextMark {
  value: string
  x: number
  y: number
  size: number
  anchor: Anchor
  angle: number
  width: number
  /** Below 1 where the text was condensed to fit. */
  squeeze: number
}

/** Collects shapes in points, and where the data lies, so that a legend can keep clear of it. */
export class Pen {
  parts: string[] = []
  busy: Point[] = []
  /** Every text as placed and the thinnest line, for the figure check. */
  texts: TextMark[] = []
  thin = Infinity
  /** What the plots notice about themselves while they are drawn. */
  found: Finding[] = []
  private notes: number[][] = []
  constructor(readonly s: Style, readonly type: Type) {}
  tell(level: Finding['level'], rule: Finding['rule'], message: string) {
    this.found.push({ rule, level, message })
  }
  line(x: number, y: number, X: number, Y: number, stroke: string, width = this.s.rule, dash = '') {
    this.thin = Math.min(this.thin, width)
    this.parts.push(`<line x1="${place(x)}" y1="${place(y)}" x2="${place(X)}" y2="${place(Y)}" stroke="${stroke}" stroke-width="${place(width)}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`)
  }
  rect(x: number, y: number, w: number, h: number, fill: string, opacity = 1, stroke = '') {
    this.parts.push(`<rect x="${place(x)}" y="${place(y)}" width="${place(w)}" height="${place(h)}" fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}${stroke ? ` stroke="${stroke}" stroke-width="${place(this.s.rule)}"` : ''}/>`)
  }
  area(points: Point[], fill: string, opacity: number) {
    this.parts.push(`<polygon points="${points.map((p) => p.map(place).join(',')).join(' ')}" fill="${fill}" fill-opacity="${opacity}"/>`)
    this.along(points)
  }
  /** Lines of a colour within a closed shape. */
  hatch(shape: Point[], color: string, hatch: Hatch) {
    const d = hatchPath(shape, hatch, this.s.size * 0.5)
    if (!d) return
    this.thin = Math.min(this.thin, this.s.rule)
    this.parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${place(this.s.rule)}"/>`)
  }
  /** A light tint of a colour, lines over it and an edge around it. Below 1 the tint lets what is behind it through. */
  hatched(shape: Point[], color: string, hatch: Hatch, opacity = 1) {
    const at = shape.map((p) => p.map(place).join(',')).join(' ')
    this.parts.push(`<polygon points="${at}" fill="${opacity < 1 ? color : tint(color, 0.25)}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}/>`)
    this.hatch(shape, color, hatch)
    if (opacity >= 1) this.parts.push(`<polygon points="${at}" fill="none" stroke="${color}" stroke-width="${place(this.s.rule)}" stroke-linejoin="round"/>`)
    for (const p of shape) this.busy.push(p)
  }
  path(points: Point[], box: Box, stroke: string, width = this.s.line, dash = '') {
    const d = clippedPath(points, box, place)
    if (d) this.thin = Math.min(this.thin, width)
    if (d) this.parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${place(width)}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ' stroke-linecap="round"'}/>`)
    this.along(points)
    return !!d
  }
  dot(x: number, y: number, color: string, shape: MarkerShape = 'circle', open = false, { size, opacity = 1 }: { size?: number; opacity?: number } = {}) {
    const width = Math.max(0.5, this.s.line * 0.7)
    // The outline of an open marker stays inside the size of a filled one. The shapes have about equal areas.
    const r = (size ?? this.s.marker) / 2 - (open ? width / 2 : 0)
    const thin = opacity < 1
    const paint = open ? `fill="${thin ? 'none' : paper}" stroke="${color}" stroke-width="${place(width)}"${thin ? ` stroke-opacity="${opacity}"` : ''}` : `fill="${color}"${thin ? ` fill-opacity="${opacity}"` : ''}`
    const at = (points: number[][]) => points.map(([a, b]) => place(x + a * r) + ',' + place(y + b * r)).join(' ')
    if (shape === 'circle') this.parts.push(`<circle cx="${place(x)}" cy="${place(y)}" r="${place(r)}" ${paint}/>`)
    else if (shape === 'square') this.parts.push(`<rect x="${place(x - r * 0.9)}" y="${place(y - r * 0.9)}" width="${place(r * 1.8)}" height="${place(r * 1.8)}" ${paint}/>`)
    else this.parts.push(`<polygon points="${at(shape === 'triangle' ? [[0, -1.35], [1.17, 0.68], [-1.17, 0.68]] : [[0, -1.27], [1.27, 0], [0, 1.27], [-1.27, 0]])}" ${paint}/>`)
    this.busy.push([x, y])
  }
  text(value: string, x: number, y: number, options: Parameters<typeof drawText>[4] = {}) {
    if (value.trim()) {
      const { size = this.type.size, anchor = 'middle', angle = 0, room = Infinity, bold } = options
      const natural = textWidth(value, this.type, size, bold)
      this.texts.push({ value, x, y, size, anchor, angle, width: Math.min(room, natural), squeeze: Math.min(1, room / natural) })
    }
    this.parts.push(drawText(this.type, value, x, y, { fill: this.s.ink, ...options }))
  }
  /** Another drawing on the same page. */
  join(child: Pen) {
    // Arguments of one call are limited in number, and a cloud of points is not.
    for (const part of child.parts) this.parts.push(part)
    this.texts.push(...child.texts)
    this.found.push(...child.found)
    this.thin = Math.min(this.thin, child.thin)
  }
  /** Another drawing, moved to its place. */
  embed(child: Pen, x: number, y: number) {
    this.parts.push(`<g transform="translate(${place(x)} ${place(y)})">${child.parts.join('')}</g>`)
    this.texts.push(...child.texts.map((t) => ({ ...t, x: t.x + x, y: t.y + y })))
    this.found.push(...child.found)
    this.thin = Math.min(this.thin, child.thin)
  }
  /** Text over data stands on a light patch, a row lower if another note is there. */
  note(value: string, x: number, y: number, box: Box, anchor: 'start' | 'end' = 'start') {
    const { size } = this.s
    const room = box.right - box.left - size
    const w = Math.min(room, textWidth(value, this.type))
    const l = Math.max(box.left + size * 0.4, Math.min(box.right - size * 0.4 - w, anchor === 'end' ? x - w : x))
    while (this.notes.some(([a, c, v]) => l < c + size * 0.4 && a < l + w + size * 0.4 && Math.abs(v - y) < size * 1.2) && y < box.bottom - size * 1.5) y += size * 1.25
    this.notes.push([l, l + w, y])
    this.rect(l - size * 0.15, y - size * 0.85, w + size * 0.3, size * 1.1, paper, 0.8)
    this.text(value, l, y, { anchor: 'start', room })
    for (let i = 0; i <= 8; i++) this.busy.push([l + (w * i) / 8, y - size * 0.4])
  }
  /** Text beside points. Each takes the side with the fewest marks in its way, or the side it asks for. */
  labels(items: { x: number; y: number; text: string; side?: string; size?: number }[], box: Box) {
    const { size } = this.s
    const placed: { x: number; y: number; w: number; h: number }[] = []
    const spots = items.map((item) => {
      const w = textWidth(item.text, this.type), h = size * 0.95, away = (item.size ?? this.s.marker) / 2 + size * 0.3
      const at = (dx: number, dy: number) => {
        const off = dx && dy ? away * 0.5 : away
        return { x: item.x + (dx > 0 ? off : dx < 0 ? -off - w : -w / 2), y: item.y + (dy > 0 ? off : dy < 0 ? -off - h : -h / 2), w, h }
      }
      const sides: Record<string, [number, number]> = { right: [1, 0], left: [-1, 0], above: [0, -1], below: [0, 1] }
      const options = item.side ? [at(...sides[item.side])] : [at(1, 0), at(-1, 0), at(0, -1), at(0, 1), at(0.7, -0.7), at(-0.7, -0.7), at(0.7, 0.7), at(-0.7, 0.7)]
      const cost = (a: { x: number; y: number }) => {
        const out = a.x < box.left + 1 || a.x + w > box.right - 1 || a.y < box.top + 1 || a.y + h > box.bottom - 1 ? 1e6 : 0
        const over = placed.filter((c) => a.x < c.x + c.w + 1 && c.x < a.x + w + 1 && a.y < c.y + c.h && c.y < a.y + h).length
        return out + over * 1e4 + this.busy.filter(([u, v]) => u > a.x - 1 && u < a.x + w + 1 && v > a.y && v < a.y + h && Math.hypot(u - item.x, v - item.y) > 0.5).length
      }
      const best = options.map((a) => ({ a, cost: cost(a) })).reduce((m, o) => (o.cost < m.cost ? o : m))
      placed.push(best.a)
      return { ...best, text: item.text }
    })
    for (const { a, cost, text } of spots) {
      if (cost) this.rect(a.x - size * 0.1, a.y, a.w + size * 0.2, a.h, paper, 0.8)
      this.text(text, a.x, a.y + size * 0.8, { anchor: 'start' })
      for (let i = 0; i <= 6; i++) this.busy.push([a.x + (a.w * i) / 6, a.y + a.h / 2])
    }
  }
  dash = (pattern: string) => pattern.trim().split(/\s+/).filter(Boolean).map((n) => place(Number(n) * this.s.line * 0.7)).join(' ')
  private along(points: Point[]) {
    const step = this.s.size / 2
    points.forEach(([x, y], i) => {
      const [u, v] = points[Math.max(0, i - 1)]
      const n = Math.min(400, Math.ceil(Math.hypot(x - u, y - v) / step))
      for (let j = 1; j <= n; j++) this.busy.push([u + ((x - u) * j) / n, v + ((y - v) * j) / n])
    })
  }
}

/** Labelled lines from the foot of the plot to its top. */
export function uprights(pen: Pen, b: Box, marks: readonly { value: number; label: string; color?: string; dash?: string }[]) {
  const { size, ink } = pen.s
  for (const m of [...marks].sort((p, q) => p.value - q.value)) {
    const x = b.x(m.value)
    if (x < b.left - 0.01 || x > b.right + 0.01) continue
    pen.path([[x, b.top], [x, b.bottom]], b, m.color ?? ink, pen.s.rule, pen.dash(m.dash ?? '4 3'))
    if (!m.label.trim()) continue
    const late = x > (b.left + b.right) / 2
    pen.note(m.label, late ? x - size * 0.4 : x + size * 0.4, b.top + size * 1.5, b, late ? 'end' : 'start')
  }
}

/** An interval with caps as wide as the marker it belongs to. */
export function whisker(pen: Pen, b: Box, at: number, ends: Extent, stroke: string, level = false, up = b.y) {
  const { rule, marker } = pen.s
  const half = marker / 2
  const [from, to] = level ? [b.left, b.right] : [b.top, b.bottom]
  const [p, q] = ends.map(level ? b.x : up)
  pen.path(level ? [[p, at], [q, at]] : [[at, p], [at, q]], b, stroke, rule)
  for (const v of [p, q]) {
    if (v < from - 0.01 || v > to + 0.01) continue
    if (level) pen.line(v, at - half, v, at + half, stroke, rule)
    else pen.line(at - half, v, at + half, v, stroke, rule)
  }
}

