/** Box plots for print, in one row or in groups side by side. */
import type { Boxes } from './analysis.js'
import { reach, type Axis } from './print-axes.js'
import { corner4, type Entry, type Frame } from './print-layout.js'
import type { Pen, Style } from './print-pen.js'
import type { Publication } from './publication.js'
import { reportColors } from './report-core.js'

const plain = '#d5e5e2'

export function boxFrame(a: Boxes, p: Publication, s: Style): Frame {
  const upright = p.orientation === 'vertical'
  let lo = Infinity, hi = -Infinity
  for (const { summary: v } of a.boxes) if (v) for (const n of [v.min, v.max, v.mean ?? v.min, ...(v.outliers ?? [])]) {
    lo = Math.min(lo, n)
    hi = Math.max(hi, n)
  }
  if (lo > hi) [lo, hi] = a.scale ? [1, 10] : [0, 1]
  const [from, to] = reach({ lo, hi, min: a.domain?.[0], max: a.domain?.[1], pad: true, log: !!a.scale })
  const groups = [...new Set(a.boxes.flatMap((v) => (v.group === undefined ? [] : [v.group])))]
  const many = groups.length || 1
  // Without groups each box has a place of its own, also when two labels are alike.
  const rows = groups.length ? [...new Set(a.boxes.map((v) => v.label))].map((label) => ({ label, boxes: groups.map((g) => a.boxes.find((v) => v.label === label && v.group === g)) }))
    : a.boxes.map((v) => ({ label: v.label, boxes: [v] }))
  const count = ({ boxes }: (typeof rows)[number]) => boxes.map((v) => v?.summary?.n ?? 0)
  const fixed = rows.map((v, value) => {
    const n = count(v)
    return { value, label: v.label + (a.showN === false ? '' : n.some(Boolean) ? ` (n\u00a0=\u00a0${n.join(', ')})` : ' (none)') }
  })
  const n = rows.length
  const labels: Axis = { lo: -0.5, hi: n - 0.5, category: true, reverse: !upright, fixed, title: a.labelTitle }
  const values: Axis = { lo: from, hi: to, title: a.unit, ...(a.scale ? { log: true, auto: 'decades' } : {}) }
  const on = p.grid === 'major'
  const color = (g: number) => a.colors?.[g] ?? reportColors[g % reportColors.length]
  return {
    x: upright ? labels : values, y: upright ? values : labels, lanes: many,
    shape: upright ? 1.5 : 10, entries: groups.map((label, g): Entry => ({ label, color: color(g), mark: 'fill', opacity: a.hatches?.[g] ? 1 : 0.45, ...(a.hatches?.[g] ? { hatch: a.hatches[g]! } : {}) })), grid: { x: on && !upright, y: on && upright },
    paint(b, pen: Pen) {
      const slot = (upright ? b.right - b.left : b.bottom - b.top) / n
      const half = groups.length ? Math.min(s.size * 1.5, (0.34 * slot) / many) : Math.min(s.size * 1.5, 0.3 * slot)
      const at = upright ? b.y : b.x, row = upright ? b.x : b.y
      const [near, far] = [at(from), at(to)].sort((q, r) => q - r)
      const inside = (v: number) => at(v) >= near - 0.01 && at(v) <= far + 0.01
      const held = (v: number) => Math.max(near, Math.min(far, at(v)))
      const across = (v: number, c: number, r: number, width: number) => {
        if (!inside(v)) return
        if (upright) pen.line(c - r, at(v), c + r, at(v), s.ink, width)
        else pen.line(at(v), c - r, at(v), c + r, s.ink, width)
      }
      const along = (v: number, w: number, c: number) => upright ? pen.line(c, held(v), c, held(w), s.ink) : pen.line(held(v), c, held(w), c, s.ink)
      const dot = (v: number, c: number, ...rest: [string, 'circle' | 'diamond', boolean, { size: number }]) => { if (inside(v)) upright ? pen.dot(c, at(v), ...rest) : pen.dot(at(v), c, ...rest) }
      const few = a.boxes.filter((v) => v.summary && v.summary.n < 5)
      if (few.length) pen.tell('advice', 'few-readings', `${few.length} ${few.length > 1 ? 'boxes stand' : 'box stands'} for fewer than 5 readings. Show such readings as points.`)
      if (!a.whiskers) pen.tell('advice', 'whiskers', 'The figure does not say where the whiskers end. Say it in the caption.')
      const off = a.boxes.filter(({ summary: v }) => v && [v.min, v.max, ...(v.outliers ?? [])].some((w) => !inside(w))).length
      if (off) pen.tell('problem', 'outside', `Readings of ${off} ${off > 1 ? 'boxes' : 'box'} lie outside the axis and are not shown. Widen the limits, or say so in the caption.`)
      rows.forEach(({ boxes }, i) => boxes.forEach((box, g) => {
        const v = box?.summary
        if (!v) return
        const c = row(i) + (g - (many - 1) / 2) * ((0.84 * slot) / many)
        along(v.min, v.q1, c)
        along(v.q3, v.max, c)
        across(v.min, c, half * 0.5, s.rule)
        across(v.max, c, half * 0.5, s.rule)
        const top = Math.min(held(v.q1), held(v.q3)), span = Math.abs(held(v.q3) - held(v.q1))
        const hatch = groups.length ? a.hatches?.[g] : a.hatches?.[0], own = groups.length ? color(g) : box.color ?? a.colors?.[0] ?? s.ink
        const [fill, opacity] = groups.length ? [color(g), 0.45] : box.color ? [box.color, 0.45] : a.colors?.[0] ? [a.colors[0], 0.45] : [plain, 1]
        const [l, t, w, h] = upright ? [c - half, top, 2 * half, span] : [top, c - half, span, 2 * half]
        if (hatch) {
          pen.hatched(corner4(l, t, w, h), own, hatch)
          pen.rect(l, t, w, h, 'none', 1, s.ink)
        } else pen.rect(l, t, w, h, fill, opacity, s.ink)
        across(v.median, c, half, s.rule * 2.2)
        for (const o of v.outliers ?? []) dot(o, c, s.ink, 'circle', true, { size: s.marker * 0.7 })
        if (v.mean !== undefined) dot(v.mean, c, s.ink, 'diamond', true, { size: s.marker * 0.9 })
        for (let k = 0; k <= 10; k++) {
          const w = v.min + ((v.max - v.min) * k) / 10
          for (const q of [c - half, c + half]) pen.busy.push(upright ? [q, held(w)] : [held(w), q])
        }
      }))
    },
  }
}
