import { readAnalysis, type Boxes, type Extent, type Observation, type Panels } from './analysis.js'
import { labelBody, shownLength, check, escape, grouped, niceRange, niceTicks, outlinedLabel, px, type ReportFont } from './report-core.js'
import { plainText } from './rich-text.js'
import type { PlotArea } from './profile.js'
import { isPublication } from './publication.js'
import { publicationArtwork } from './publication-svg.js'

const ink = '#193940',
  muted = '#46616b',
  grid = '#dce5e8'
/** As in the live profile: percent grade as a bar height, with cliffs held to the row. */
export const gradeBar = (grade: number) => Math.max(-21, Math.min(21, grade * 1.2))
const fmt = (n: number) => String(Number(n.toPrecision(5)))
export function limits(values: number[], given?: Extent): Extent {
  let min = Infinity,
    max = -Infinity
  for (const v of values) {
    min = Math.min(min, v)
    max = Math.max(max, v)
  }
  if (given) {
    check(given[0] <= min && given[1] >= max, 'data outside axis limits')
    return given
  }
  if (!values.length) return [0, 1]
  const pad = min === max ? Math.max(1, Math.abs(min) * 0.05) : 0
  return [min - pad, max + pad]
}
function ticks([lo, hi]: Extent, n = 5) {
  return niceTicks(lo, hi, n).map((value) => ({ value, label: Number.isInteger(value) ? String(value) : fmt(value) }))
}

const boxRange = (boxes: Boxes['boxes']): Extent =>
  niceRange(...limits(boxes.flatMap((b) => (b.summary ? [b.summary.min, b.summary.max] : []))))

/** Break the area independently when bounds disappear, even with a continuous centre. */
export function traceRuns(points: readonly Observation[], band = false, maxGap = Infinity) {
  const runs: Observation[][] = []
  let run: Observation[] = []
  for (const p of points) {
    if (p.y === null || (band && !p.range)) {
      run = []
      continue
    }
    if (!run.length || p.x - run[run.length - 1].x > maxGap) {
      run = []
      runs.push(run)
    }
    run.push(p)
  }
  return runs
}

export function analysisArtwork(input: unknown, font?: ReportFont): { svg: string; width: number; height: number; plots: PlotArea[] } {
  const a = readAnalysis(input)
  return isPublication(a.publication) ? publicationArtwork(a, font) : paint(a, font)
}

/** Paginate the validated model, never clipped SVG. Reuse the full population's
 * domain on every sheet, including tiles containing only missing observations. */
export function analysisPages(input: unknown, font?: ReportFont) {
  const a = readAnalysis(input)
  if (isPublication(a.publication)) return [publicationArtwork(a, font)]
  type Item = typeof a
  const pages: Item[] = []
  let domain: Extent | undefined
  if (a.kind === 'box') {
    domain = boxRange(a.boxes)
    for (let i = 0; i < a.boxes.length; i += 12) pages.push({ ...a, boxes: a.boxes.slice(i, i + 12) })
  } else if (a.kind === 'matrix') {
    domain = limits(a.cells.flat().filter((v): v is number => v !== null))
    for (let i = 0; i < a.rows.length; i += 12)
      for (let j = 0; j < a.columns.length; j += 8)
        pages.push({
          ...a,
          rows: a.rows.slice(i, i + 12),
          columns: a.columns.slice(j, j + 8),
          cells: a.cells.slice(i, i + 12).map((row) => row.slice(j, j + 8)),
        })
  } else if (a.kind === 'panels') {
    const x = limits(
      a.panels.flatMap((p) => p.series.flatMap((s) => s.points.map((pt) => pt.x))),
      a.domain,
    )
    for (const panel of a.panels) pages.push({ ...a, domain: x, panels: [panel] })
  } else pages.push(a)
  return pages.map((p, i) =>
    paint(p, font, { domain, part: pages.length === 1 ? '' : '  (' + (i + 1) + '/' + pages.length + ')' }),
  )
}

function paint(a: ReturnType<typeof readAnalysis>, font?: ReportFont, print?: { domain?: Extent; part: string }) {
  const plots: PlotArea[] = []
  const width = a.kind === 'matrix' ? Math.max(1060, 246 + a.columns.length * 84) : 1100
  const left = 106,
    right = width - 60
  const parts: string[] = []
  function text(x: number, y: number, s: string, space: number, size = 15, anchor = 'start', color = ink) {
    if (!s.trim()) return
    if (print) size = Math.max(18, size)
    if (font) {
      parts.push(outlinedLabel(font, s, size, x, y, color, space, false, anchor))
      return
    }
    const fit = shownLength(s) * size * 0.57 > space ? ' textLength="' + px(space) + '" lengthAdjust="spacingAndGlyphs"' : ''
    parts.push(
      `<text x="${px(x)}" y="${px(y)}" fill="${color}" font-size="${size}" text-anchor="${anchor}"${fit}>${labelBody(s, size)}</text>`,
    )
  }
  function rect(x: number, y: number, w: number, h: number, c: string, opacity = 1) {
    parts.push(
      `<rect x="${px(x)}" y="${px(y)}" width="${px(w)}" height="${px(h)}" fill="${c}" fill-opacity="${opacity}"/>`,
    )
  }
  function line(x: number, y: number, X: number, Y: number, c = grid, stroke = 1, dash = false) {
    parts.push(
      `<line x1="${px(x)}" y1="${px(y)}" x2="${px(X)}" y2="${px(Y)}" stroke="${c}" stroke-width="${stroke}"${dash ? ' stroke-dasharray="6 4"' : ''}/>`,
    )
  }
  function dot(x: number, y: number, c: string, r = 3.5) {
    parts.push(`<circle cx="${px(x)}" cy="${px(y)}" r="${r}" fill="${c}"/>`)
  }
  function key(items: { label: string; color: string; dashed?: boolean; mark?: 'dot' | 'fill' }[], start: number) {
    const cols = Math.min(items.length, 3),
      cell = (width - 76) / cols
    items.forEach((s, i) => {
      const x = 38 + cell * (i % cols),
        y = start + 24 * Math.floor(i / cols)
      // The key shows a series as the plot does: a dot for marks alone, a filled patch for a band alone.
      if (s.mark === 'dot') dot(x + 12, y - 5, s.color)
      else if (s.mark === 'fill') rect(x, y - 11, 24, 12, s.color, 0.3)
      else line(x, y - 5, x + 24, y - 5, s.color, 3, s.dashed)
      text(x + 32, y, s.label, cell - 46, 14)
    })
    return start + Math.ceil(items.length / cols) * 24
  }
  const position = (v: number, [lo, hi]: Extent, l = left, r = right) => l + ((v - lo) / (hi - lo)) * (r - l)
  function axis(domain: Extent, y: number, l = left, r = right, custom?: Panels['ticks'], drop = 0) {
    line(l, y, r, y, muted)
    const labels = custom ?? ticks(domain)
    labels.forEach(({ value, label }, i) => {
      const x = position(value, domain, l, r)
      if (x < l - 0.01 || x > r + 0.01) return
      const room = Math.min(
        i ? x - position(labels[i - 1].value, domain, l, r) : Infinity,
        i + 1 < labels.length ? position(labels[i + 1].value, domain, l, r) - x : Infinity,
      )
      text(x, y + 21 + drop, label, Math.max(5, Math.min(room - 4, x * 2 - 8, (width - x) * 2 - 8)), 14, 'middle', muted)
    })
  }
  text(36, 35, a.options.title + (print?.part ?? ''), width - 72, 23)
  let top = a.options.title || print?.part ? 61 : 26
  if (a.options.description) {
    text(36, top, a.options.description, width - 72, 15, 'start', muted)
    top += 24
  }
  if (a.kind === 'panels') {
    const domain = limits(
      a.panels.flatMap((p) => p.series.flatMap((s) => s.points.map((pt) => pt.x))),
      a.domain,
    )
    for (const panel of a.panels) {
      text(36, top + 9, [panel.label === a.options.title ? '' : panel.label, panel.unit].filter(Boolean).join(' · '), width - 72, 18)
      // Keep the shared horizontal extent and labelled dates stable across toggles.
      const visible = panel.series.filter((s) => !s.hidden)
      const values = visible.flatMap((s) => s.points.flatMap((p) => (p.y === null ? [] : [p.y, ...(p.range ?? [])])))
      // Explicit limits stay authoritative. Only opt-in guides may widen an automatic axis.
      const refs = panel.references ?? []
      const range = limits(
        [
          ...values,
          ...(a.zeroBaseline && !panel.domain && values.length ? [0] : []),
          ...refs.filter((r) => r.extendScale && !panel.domain).map((r) => r.value),
        ],
        panel.domain,
      )
      // As on a live axis, an automatic range ends on round values.
      const yd: Extent = panel.domain ? range : niceRange(range[0], range[1], 4)
      const guides = refs.filter((r) => r.value >= yd[0] && r.value <= yd[1])
      const entries: { label: string; color: string; dashed?: boolean; mark?: 'dot' | 'fill' }[] =
        a.legend === false
          ? []
          : visible.map((s) => ({
              label: [s.name, s.band].filter(Boolean).join(' · '),
              color: s.color!,
              dashed: s.dashed,
              mark: s.bandOnly ? 'fill' : s.marksOnly ? 'dot' : undefined,
            }))
      for (const r of guides) entries.push({ label: r.label || fmt(r.value), color: r.color!, dashed: r.dashed })
      top = entries.length ? key(entries, top + 34) + 2 : top + 30
      const graded = visible.some((s) => s.grades)
      const bottom = top + (a.panels.length > 1 ? 164 : 288)
      // Grade bars stand on a line of their own, below the plot and clear of its tick labels.
      const gradeAxis = bottom + 24
      plots.push({ left, right, top, bottom, domain })
      const x = (v: number) => position(v, domain),
        y = (v: number) => position(v, yd, bottom, top)
      for (const t of ticks(yd, 4)) {
        if (a.grid !== false) line(left, y(t.value), right, y(t.value))
        text(left - 10, y(t.value) + 5, /^-?\d+$/.test(t.label) ? grouped(t.value) : t.label, left - 25, 14, 'end', muted)
      }
      if (yd[0] < 0 && yd[1] > 0) line(left, y(0), right, y(0), muted)
      if (a.verticalGrid)
        for (const tick of a.ticks ?? ticks(domain)) {
          if (tick.value >= domain[0] && tick.value <= domain[1])
            line(x(tick.value), top, x(tick.value), bottom, grid, 1, true)
        }
      axis(domain, bottom, left, right, a.ticks, graded ? 48 : 0)
      for (const guide of guides) line(left, y(guide.value), right, y(guide.value), guide.color!, 1.8, guide.dashed)
      if (a.marker != null && a.marker >= domain[0] && a.marker <= domain[1])
        line(x(a.marker), top, x(a.marker), bottom, ink, 1.5, true)
      for (const m of a.markers ?? []) {
        if (m.value < domain[0] || m.value > domain[1]) continue
        const at = x(m.value),
          late = at > (left + right) / 2
        line(at, top, at, bottom, muted, 1.5, true)
text(at, top - 6, m.label, (late ? at - left : right - at) - 14, 14, late ? 'end' : 'start', muted)
      }
      if (!values.length) text((left + right) / 2, (top + bottom) / 2, 'No observations', 300, 16, 'middle', muted)
      const pair = (p: Observation, v: number) => px(x(p.x)) + ',' + px(y(v))
      for (const s of visible)
        if (s.band) {
          for (const run of traceRuns(s.points, true, a.maxGap)) {
            const bound = (i: number) => run.map((p) => pair(p, p.range![i]))
            if (run.length === 1 || s.marksOnly) {
              for (const p of run) line(x(p.x), y(p.range![0]), x(p.x), y(p.range![1]), s.color!, 3)
            } else
              parts.push(
                `<polygon points="${[...bound(0), ...bound(1).reverse()].join(' ')}" fill="${s.color}" fill-opacity="${s.bandOnly ? 0.3 : 0.18}"/>`,
              )
          }
        }
      for (const s of visible) {
        const found = traceRuns(s.points, false, a.maxGap)
        if (s.area)
          for (const run of found)
            if (run.length > 1)
              parts.push(
                `<polygon points="${px(x(run[0].x))},${px(bottom)} ${run.map((p) => pair(p, p.y!)).join(' ')} ${px(x(run[run.length - 1].x))},${px(bottom)}" fill="${s.color}" fill-opacity="0.14"/>`,
              )
        if (s.grades)
          for (const run of found)
            run.slice(1).forEach((p, i) => {
              const q = run[i]
              if (p.x <= q.x) return
              const bar = gradeBar(((p.y! - q.y!) / (p.x - q.x)) * 100)
              rect(x(q.x), gradeAxis - Math.max(0, bar), x(p.x) - x(q.x), Math.abs(bar), s.color!, 0.48)
            })
      }
      if (graded) line(left, gradeAxis, right, gradeAxis, muted)
      for (const s of visible) {
        if (s.bandOnly) continue
        const found = traceRuns(s.points, false, a.maxGap)
        for (const run of found) {
          if (run.length > 1 && !s.marksOnly)
            parts.push(
              `<polyline points="${run.map((p) => pair(p, p.y!)).join(' ')}" stroke="${s.color}" stroke-width="2.2" fill="none"${s.dashed ? ' stroke-dasharray="7 5"' : ''}/>`,
            )
          if (s.marksOnly || (run.length < 45 && !s.dashed && !s.area && !s.lineOnly) || run.length === 1)
            for (const p of run) dot(x(p.x), y(p.y!), s.color!)
        }
        if (s.ends && found.length) {
          const from = found[0][0],
            to = found[found.length - 1].slice(-1)[0]
          dot(x(from.x), y(from.y!), '#16a34a', 6)
          rect(x(to.x) - 5, y(to.y!) - 5, 10, 10, '#dc2626')
        }
      }
      top = bottom + 57 + (graded ? 48 : 0)
    }
    text((left + right) / 2, top - 9, a.xLabel, right - left, 15, 'middle')
  } else if (a.kind === 'histogram') {
    const d: Extent = [a.bins[0].from, a.bins[a.bins.length - 1].to]
    const high = niceRange(0, Math.max(4, ...a.bins.map((b) => b.count)), 4)[1]
    text(36, top + 6, `${a.unit} · ${a.below} below · ${a.above} above · ${a.missing} missing`, width - 72)
    top += 32
    const bottom = top + 300
    for (const n of new Set(ticks([0, high], 4).map((t) => Math.round(t.value)))) {
      const y = bottom - (n / high) * 300
      line(left, y, right, y)
      text(left - 10, y + 5, grouped(n), 80, 14, 'end')
    }
    for (const b of a.bins) {
      const h = (b.count / high) * 300
      rect(position(b.from, d), bottom - h, Math.max(0.3, position(b.to, d) - position(b.from, d) - 1), h, b.color!)
    }
    axis(d, bottom)
    top = bottom + 52
    for (const m of a.markers ?? []) {
      const x = position(m.value, d)
      if (x >= left && x <= right) line(x, bottom - 300, x, bottom, ink, 2, true)
      text(left, top, m.label + ' · ' + fmt(m.value), right - left)
      top += 22
    }
  } else if (a.kind === 'box') {
    const l = 305,
      r = width - 100
    const d = print?.domain ?? boxRange(a.boxes)
    const x = (v: number) => position(v, d, l, r)
    text(36, top + 6, a.unit + ' · minimum, Q1, median, Q3, maximum', width - 72)
    top += 32
    const step = a.boxes.length > 160 ? 18 : 34
    for (const b of a.boxes) {
      const s = b.summary
      text(l - 14, top + 5, b.label, l - 40, 14, 'end')
      if (!s) text(l, top + 5, 'No observations', 300, 14)
      else {
        line(x(s.min), top, x(s.max), top, muted, 2)
        for (const n of [s.min, s.max]) line(x(n), top - 5, x(n), top + 5, muted, 2)
        rect(x(s.q1), top - 6, x(s.q3) - x(s.q1), 12, '#68bdaf')
        line(x(s.median), top - 8, x(s.median), top + 8, ink, 3)
        text(r + 10, top + 5, 'n = ' + s.n, 84, 13)
      }
      top += step
    }
    axis(d, top, l, r)
    top += 38
  } else if (a.kind === 'matrix') {
    const l = 218,
      cell = (width - l - 28) / a.columns.length
    const vals = a.cells.flat().filter((n): n is number => n !== null)
    const d = print?.domain ?? limits(vals)
    text(36, top + 6, a.unit + ' · darker cells indicate higher values · — missing', width - 72)
    top += 36
    a.columns.forEach((s, j) => text(l + (j + 0.5) * cell, top, s, cell - 10, 14, 'middle'))
    top += 10
    a.cells.forEach((row, i) => {
      text(l - 10, top + 20, a.rows[i], l - 38, 14, 'end')
      row.forEach((v, j) => {
        const t = v === null ? 0 : position(v, d, 0, 1)
        rect(l + j * cell, top, cell - 2, 29, v === null ? '#f0f1f3' : '#025452', v === null ? 1 : 0.09 + 0.91 * t)
        text(
          l + (j + 0.5) * cell,
          top + 20,
          v === null ? '—' : fmt(v),
          cell - 8,
          14,
          'middle',
          t > 0.52 ? '#ffffff' : ink,
        )
      })
      top += 31
    })
  } else {
    top = key(
      a.series.map((s) => ({ label: s.name, color: s.color! })),
      top + 6,
    )
    const cx = width / 2,
      cy = top + 244,
      spokeCount = a.axes.length
    function radial(i: number, v: number) {
      const angle = (i * 2 * Math.PI) / spokeCount
      return [cx + 200 * v * Math.sin(angle), cy - 200 * v * Math.cos(angle)] as const
    }
    for (const v of [0.25, 0.5, 0.75, 1]) {
      const polygon = a.axes.map((_, i) => radial(i, v).map(px).join(',')).join(' ')
      parts.push(`<polygon fill="none" stroke="${grid}" points="${polygon}"/>`)
    }
    const numbered = a.axes.length > 14
    a.axes.forEach((axis, i) => {
      const [x, y] = radial(i, 1.11),
        [u, v] = radial(i, 1)
      line(cx, cy, u, v)
      text(
        x,
        y + 5,
        numbered ? String(i + 1) : axis.label,
        numbered ? 26 : 195,
        14,
        Math.abs(x - cx) < 10 ? 'middle' : x < cx ? 'end' : 'start',
      )
    })
    for (const s of a.series) {
      const coords = s.values.map((v, i) => (v === null ? null : radial(i, v)))
      if (!coords.includes(null))
        parts.push(
          `<polygon fill="${s.color}" fill-opacity=".08" points="${coords.map((c) => c!.map(px).join(',')).join(' ')}"/>`,
        )
      coords.forEach((c, i) => {
        const next = coords[(i + 1) % coords.length]
        if (!c) return
        if (next) line(c[0], c[1], next[0], next[1], s.color!, 2)
        dot(c[0], c[1], s.color!)
      })
    }
    top = cy + 267
    text(36, top, 'Normalized score · rings at 0.25, 0.50, 0.75 and 1.00 · missing scores leave a gap', width - 72)
    top += 24
    a.axes.forEach((v, i) => {
      text(
        36 + (i % 3) * 342,
        top + 22 * Math.floor(i / 3),
        i + 1 + '. ' + v.label + (v.weight == null ? '' : ' · weight ' + fmt(v.weight)),
        332,
        14,
      )
    })
    top += Math.ceil(a.axes.length / 3) * 22
  }
  if (a.source) {
    text(36, top + 12, a.source, width - 72, 14, 'start', muted)
    top += 25
  }
  const height = Math.ceil(top + 18)
  check(height <= 7100, 'reduce the number of series or panels')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escape(plainText(a.options.title))}</title><desc>${escape(a.options.description ?? a.kind)}</desc><rect width="100%" height="100%" fill="#ffffff"/><g font-family="Arial,sans-serif">${parts.join('')}</g></svg>`
  return { svg, width, height, plots }
}
