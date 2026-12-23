/** Line, scatter and bar charts for print. */
import { fitBand, fitNames, fitText, seriesFit } from './report-fit.js'
import { niceRange, seriesStyle, check, clippedPath, type Point } from './report-core.js'
import { numbers, reach, steps, together, type Axis, type Reach, type Tick } from './print-axes.js'
import type { Corner, Entry, Frame } from './print-layout.js'
import { paper, uprights, whisker, type Box, type Pen, type Style } from './print-pen.js'
import type { Publication } from './publication.js'
import { textWidth } from './report-text.js'
import { dashOf, drawOf, errorEnds, ranges, type XYChart } from './report-xy.js'

export function referenceLines(p: Publication, s: Style, pen: Pen) {
  const lines = (p.referenceLines ?? []).map((r) => ({ ...r, intercept: r.intercept ?? 0, color: r.color ?? s.ink, dash: pen.dash(r.dash ?? '4 3') }))
  const width = Math.max(0.5, s.line * 0.8)
  return {
    entries: lines.filter((r) => r.label?.trim()).map((r): Entry => ({ label: r.label!, color: r.color, mark: 'line', dash: r.dash, width })),
    draw(b: Box, to: Pen, x: Axis) {
      for (const r of lines) {
        const at = (v: number): Point => [b.x(v), b.y(r.slope * v + r.intercept)]
        to.path([at(x.lo), at(x.hi)], b, r.color, width, r.dash)
      }
      if (s.legend !== 'none') return
      // Without a legend each label sits beside the upper end of its line.
      for (const r of lines) {
        if (!r.label?.trim()) continue
        const ends = [x.lo, x.hi].map((v): Point => [b.x(v), b.y(r.slope * v + r.intercept)])
        const inside = clippedPath(ends, b, String).match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number)
        if (!inside || inside.length < 4) continue
        const [u, v] = inside[1] < inside[3] ? inside : inside.slice(2)
        const base = Math.max(b.top + s.size * 1.5, v + s.size * 1.5)
        // Beside the line over the height of the label, on the side with more room.
        const [p, q] = ends
        const on = (y: number) => (p[1] === q[1] ? u : p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]))
        const [near, far] = [on(base), on(base - s.size * 0.9)]
        const left = u > (b.left + b.right) / 2
        to.note(r.label, left ? Math.min(near, far) - s.size * 0.4 : Math.max(near, far) + s.size * 0.4, base, b, left ? 'end' : 'start')
      }
    },
  }
}

export function xyFrame(chart: XYChart, p: Publication, s: Style, pen: Pen): Frame {
  const { options: o, series } = chart
  const { x0, x1, y0, y1, gap, visible, sorted, starts } = ranges(chart)
  const bars = o.view === 'bar', flip = !!o.horizontal
  const format = o.yFormat === 'percent' ? (v: number) => v + '%' : o.yFormat === 'currency'
    ? (v: number) => v.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' }) : undefined
  const equal = p.aspect?.mode === 'equal'
  let x: Axis = { lo: x0, hi: x1, title: o.xLabel, reverse: flip }
  let y: Axis = { lo: y0, hi: y1, title: o.yLabel, format }
  if (!bars) {
    let lo = Infinity, hi = -Infinity
    let left = Infinity, right = -Infinity
    for (const t of visible) t.points.forEach(([u, v], i) => {
      const [a, b] = errorEnds(u, t.xErrors?.[i]), [c, d] = errorEnds(v, t.yErrors?.[i])
      left = Math.min(left, a)
      right = Math.max(right, b)
      lo = Math.min(lo, c)
      hi = Math.max(hi, d)
    })
    const pad = o.view === 'scatter'
    const across: Reach = { lo: left, hi: right, min: o.xMin, max: o.xMax, pad, round: pad && !o.xStep && !o.xTicks }
    const up: Reach = { lo, hi, min: o.yMin, max: o.yMax, pad, round: !o.yStep && !o.yTicks }
    const [a, b] = equal ? [together(across, up), together(across, up)] : [reach(across), reach(up)]
    x = { ...x, lo: a[0], hi: a[1] }
    y = { ...y, lo: b[0], hi: b[1] }
  } else if (o.dataLabels && !o.stacked) {
    // Values stand past the ends of the bars and need room there.
    const span = (y1 - y0) * (flip ? 0.14 : 0.08)
    if (o.yMax === undefined && y1 > 0) y.hi = niceRange(y0, y1 + span)[1]
    if (o.yMin === undefined && y0 < 0) y.lo = niceRange(y0 - span, y1)[0]
  }
  const chosen = (axis: Axis, ticks?: Tick[], step?: number) =>
    ticks ? ticks.filter((t) => t.value >= axis.lo && t.value <= axis.hi) : step ? numbers(steps(axis.lo, axis.hi, step), axis.format) : undefined
  x.fixed = chosen(x, o.xTicks, o.xStep)
  y.fixed = chosen(y, o.yTicks, o.yStep)
  if (equal) {
    x.fixed ??= y.fixed
    y.fixed ??= x.fixed
  }
  if (o.categories) {
    x.category = true
    x.fixed = sorted.map((v) => ({ value: v, label: o.categories![v] }))
  } else if (bars && !x.fixed && sorted.length <= 12) x.fixed = numbers(sorted.filter((v) => v >= x.lo && v <= x.hi))

  const styles = visible.map((v) => {
    const { color, dash } = seriesStyle(dashOf(v, o.view), series.indexOf(v))
    return { color, dash: pen.dash(dash), draw: drawOf(v, o.view) }
  })
  // Series of one draw order stay as they are listed.
  const drawn = visible.map((v, i) => ({ v, ...styles[i] })).sort((a, c) => (a.v.order ?? 0) - (c.v.order ?? 0))
  const fits = visible.flatMap((v, i) => (v.fit ? [{ v, fit: v.fit, color: v.fit.color ?? styles[i].color, dash: pen.dash(v.fit.dash ?? ''), width: v.fit.lineWidthPt ?? s.line, result: seriesFit(v) }] : []))
  // Fits that share a corner share a box, each under the name of its series.
  const boxes = new Map<Corner | 'auto', string[][]>()
  for (const { v, fit, result } of fits) {
    const text = fit.box === false ? [] : fitText(fit, result)
    if (!text.length) continue
    const spot = fit.box || 'auto'
    boxes.set(spot, [...(boxes.get(spot) ?? []), fits.length > 1 ? [v.name, ...text] : text])
  }
  const refs = referenceLines(p, s, pen)
  const shades = (o.shades ?? []).map((v) => ({ ...v, color: v.color ?? '#9aa0a6', opacity: v.opacity ?? 0.25 }))
  const across = flip ? y : x, up = flip ? x : y
  const grid = p.grid ? p.grid === 'major' : p.preset !== 'journal' && !!o.grid

  function drawBars(b: Box, pen: Pen) {
    const group = o.stacked ? 1 : visible.length
    const along = flip ? b.bottom - b.top : b.right - b.left
    const bar = Math.min(s.size * 7, (0.8 * gap * along) / (x.hi - x.lo)) / group
    const [near, far] = flip ? [b.top, b.bottom] : [b.left, b.right]
    const category = flip ? b.y : b.x, amount = flip ? b.x : b.y
    const held = (v: number) => amount(Math.max(y.lo, Math.min(y.hi, v)))
    const show = (v: number) => numbers([v], format)[0].label
    visible.forEach((v, i) => v.points.forEach((point, j) => {
      const [a, value] = point
      const start = category(a) + ((o.stacked ? 0 : i) - group / 2) * bar
      const l = Math.max(near, start), r = Math.min(far, start + bar)
      const origin = starts.get(point) ?? 0, total = origin + value
      if (r <= l || Math.max(origin, total) < y.lo || Math.min(origin, total) > y.hi) return
      const base = held(origin), end = held(total)
      const [bx, by, bw, bh] = flip ? [Math.min(base, end), l, Math.abs(base - end), r - l] : [l, Math.min(base, end), r - l, Math.abs(base - end)]
      pen.rect(bx, by, bw, bh, v.colors?.[j] ?? styles[i].color)
      if (v.yErrors?.[j] != null) whisker(pen, b, flip ? by + bh / 2 : bx + bw / 2, errorEnds(value, v.yErrors[j]), s.ink, flip)
      for (let k = 0; k <= 10; k++) pen.busy.push([bx + (bw * k) / 10, by], [bx + bw / 2, by + (bh * k) / 10])
      if (!o.dataLabels || total < y.lo || total > y.hi) return
      const reach = errorEnds(value, v.yErrors?.[j])[value < 0 ? 0 : 1], tip = held(reach)
      const text = show(value), w = textWidth(text, pen.type)
      const beside = flip ? tip + (value < 0 ? -1 : 1) * (w / 2 + s.size * 0.35) : bx + bw / 2
      for (const t of [-0.5, 0, 0.5]) pen.busy.push([beside + t * w, flip ? by + bh / 2 : tip + (value < 0 ? 0.7 : -0.7) * s.size])
      if (o.stacked) {
        if (bw < w + 2 || bh < s.size * 1.2) return
        pen.rect(bx + (bw - w) / 2 - 1, by + bh / 2 - s.size * 0.55, w + 2, s.size * 1.1, paper)
        pen.text(text, bx + bw / 2, by + bh / 2 + s.size * 0.35)
      } else if (flip) pen.text(text, tip + (value < 0 ? -1 : 1) * s.size * 0.35, by + bh / 2 + s.size * 0.35, { anchor: value < 0 ? 'end' : 'start' })
      else pen.text(text, bx + bw / 2, value < 0 ? tip + s.size : tip - s.size * 0.35, { room: Math.max(bw, (gap * along) / (x.hi - x.lo) / group) })
    }))
    if (y.lo < 0 && y.hi > 0) {
      if (flip) pen.line(amount(0), b.top, amount(0), b.bottom, s.ink)
      else pen.line(b.left, amount(0), b.right, amount(0), s.ink)
    }
  }

  return {
    x: across, y: up, shape: 1.5, grid: { x: grid && !across.category, y: grid && !up.category },
    boxes: [...boxes].map(([spot, blocks]) => ({ spot, blocks })),
    entries: [
      ...visible.flatMap((v, i): Entry[] => {
        const { draw, color, dash } = styles[i]
        const fit = fits.find((f) => f.v === v)
        const dots = { shape: v.marker, open: v.open, size: v.markerSizePt }
        if (bars) return [{ label: v.name, color, dash, mark: 'bar', dots: !!v.marker, ...dots }]
        // A fit in the look of its series shares the entry, as one line through the marker.
        const own = fit && (fit.fit.label?.trim() || fit.fit.color || fit.dash || draw !== 'points')
        const entry: Entry = { label: v.name, color, dash: v.fit ? '' : dash, mark: draw !== 'points' || (fit && !own) ? 'line' : 'dot', dots: draw === 'both' || !!fit, ...dots }
        if (v.lineWidthPt) entry.width = v.lineWidthPt
        return own ? [entry, { label: fit.fit.label?.trim() || (visible.length > 1 ? v.name + ', ' : '') + fitNames[fit.fit.method] + ' fit', color: fit.color, dash: fit.dash, mark: 'line', width: fit.width }] : [entry]
      }),
      ...shades.filter((v) => v.label?.trim()).map((v): Entry => ({ label: v.label!, color: v.color, mark: 'fill', opacity: v.opacity })),
      ...refs.entries,
    ],
    paint(b, pen) {
      for (const v of shades) {
        const upright = (v.axis === 'x') !== flip
        const axis = v.axis === 'x' ? x : y, at = upright ? b.x : b.y
        const from = Math.max(axis.lo, v.from ?? axis.lo), to = Math.min(axis.hi, v.to ?? axis.hi)
        if (to <= from) continue
        const [near, far] = [at(from), at(to)].sort((m, n) => m - n)
        if (upright) pen.rect(near, b.top, far - near, b.bottom - b.top, v.color, v.opacity)
        else pen.rect(b.left, near, b.right - b.left, far - near, v.color, v.opacity)
      }
      if (bars) drawBars(b, pen)
      else {
        refs.draw(b, pen, x)
        const spans = fits.map((f) => {
          const xs = f.v.points.map((t) => t[0])
          const from = Math.max(x.lo, xs.reduce((a, v) => Math.min(a, v), Infinity)), to = Math.min(x.hi, xs.reduce((a, v) => Math.max(a, v), -Infinity))
          return { ...f, from, to }
        })
        for (const { fit, result, color, from, to } of spans) {
          if (!fit.band || to <= from) continue
          const held = (v: number) => b.y(Math.max(y.lo, Math.min(y.hi, v)))
          const band = fitBand(result, from, to)
          pen.area([...band.map(([u, low]): Point => [b.x(u), held(low)]), ...band.map(([u, , high]): Point => [b.x(u), held(high)]).reverse()], color, 0.18)
        }
        let marks = 0
        const inside = ([u, v]: Point) => u >= b.left - 0.01 && u <= b.right + 0.01 && v >= b.top - 0.01 && v <= b.bottom + 0.01
        for (const { v, color } of drawn) if (v.band && v.yErrors) {
          const held = (n: number) => b.y(Math.max(y.lo, Math.min(y.hi, n)))
          let run: { at: number; ends: [number, number] }[] = []
          const shade = () => {
            if (run.length > 1) pen.area([...run.map((t): Point => [t.at, held(t.ends[0])]), ...run.map((t): Point => [t.at, held(t.ends[1])]).reverse()], color, 0.2)
            run = []
          }
          v.points.forEach(([u, w], j) => {
            const error = v.yErrors![j]
            if (error == null || u < x.lo || u > x.hi) shade()
            else run.push({ at: b.x(u), ends: errorEnds(w, error) })
          })
          shade()
        }
        for (const { v, color, dash, draw } of drawn) {
          const points = v.points.map(([a, c]): Point => [b.x(a), b.y(c)])
          const dots = (some: Point[]) => some.filter(inside).forEach(([a, c]) => { pen.dot(a, c, color, v.marker, v.open, { size: v.markerSizePt }); marks++ })
          v.points.forEach((point, j) => {
            if (!inside(points[j])) return
            if (v.xErrors?.[j] != null) whisker(pen, b, points[j][1], errorEnds(point[0], v.xErrors[j]), color, true)
            if (v.yErrors?.[j] != null && !v.band) whisker(pen, b, points[j][0], errorEnds(point[1], v.yErrors[j]), color)
          })
          if (draw === 'points') {
            dots(points)
            continue
          }
          let start = 0
          for (let j = 1; j <= points.length; j++) {
            if (j < points.length && (!o.maxGap || Math.abs(v.points[j][0] - v.points[j - 1][0]) <= o.maxGap)) continue
            if (j === start + 1) dots([points[start]])
            else if (pen.path(points.slice(start, j), b, color, v.lineWidthPt ?? s.line, dash)) marks++
            start = j
          }
          if (draw === 'both') dots(points)
        }
        for (const { result: r, color, dash, width, from, to } of spans)
          if (to > from) pen.path([from, to].map((v): Point => [b.x(v), b.y(r.slope * v + r.intercept)]), b, color, width, dash)
        check(marks, 'no measurements inside the selected range')
      }
      const notes = o.annotations ?? []
      uprights(pen, b, notes.filter((n) => (n.axis === 'x') !== flip))
      for (const n of notes) {
        if ((n.axis === 'x') !== flip) continue
        const at = b.y(n.value)
        if (at < b.top - 0.01 || at > b.bottom + 0.01) continue
        pen.path([[b.left, at], [b.right, at]], b, n.color ?? s.ink, s.rule, pen.dash(n.dash ?? '4 3'))
        if (n.label.trim()) pen.note(n.label, b.right - s.size * 0.6, at - s.size * 0.45 < b.top + s.size ? at + s.size * 1.1 : at - s.size * 0.45, b, 'end')
      }
      const named = visible.flatMap((v) => (v.labels ?? []).flatMap(({ point, text, side }) => {
        const [u, w] = v.points[point], [px, py] = [b.x(u), b.y(w)]
        return text.trim() && px >= b.left && px <= b.right && py >= b.top && py <= b.bottom ? [{ x: px, y: py, text, side, size: v.markerSizePt }] : []
      }))
      if (named.length) pen.labels(named, b)
    },
  }
}

