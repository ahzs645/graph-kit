/** Line, scatter and bar charts for print. */
import { fitBand, fitBandAt, fitNames, fitted, fitText, seriesFit } from './report-fit.js'
import { colorScale, tint, twoSided } from './report-color.js'
import { niceRange, seriesStyle, check, clippedPath, type Point } from './report-core.js'
import { numbers, reach, scaleBack, steps, together, type Axis, type Reach, type Tick } from './print-axes.js'
import { densityCells, drawCells } from './print-density.js'
import { corner4, type ColourBar, type Corner, type Entry, type Frame } from './print-layout.js'
import { paper, uprights, whisker, type Box, type Pen, type Style } from './print-pen.js'
import type { Publication } from './publication.js'
import { plainText } from './rich-text.js'
import { textWidth } from './report-text.js'
import { agreement, agreementText } from './report-agreement.js'
import { unitOf } from './report-units.js'
import { nText, readingsOf } from './report-split.js'
import { dashOf, drawOf, errorEnds, isStacked, offLog, ranges, type XYChart, type XYSeries } from './report-xy.js'

/** X values along a line: its ends, or enough between them to follow a curve on a log axis. */
function along(axis: Axis, from: number, to: number, curved = false): number[] {
  if (!curved) return [from, to]
  const back = scaleBack({ ...axis, lo: from, hi: to })
  return [from, ...Array.from({ length: 119 }, (_, i) => back((i + 1) / 120)), to]
}

/** Rows of X and values cut to a range of X, with new rows at its ends. */
function clipX(rows: [number, number, number][], lo: number, hi: number): [number, number, number][] {
  return rows.flatMap((row, i) => {
    const out: [number, number, number][] = []
    const last = rows[i - 1]
    if (last) for (const edge of [lo, hi]) if (last[0] < edge && row[0] > edge) {
      const t = (edge - last[0]) / (row[0] - last[0])
      out.push([edge, last[1] + t * (row[1] - last[1]), last[2] + t * (row[2] - last[2])])
    }
    if (row[0] >= lo && row[0] <= hi) out.push(row)
    return out
  })
}

export function referenceLines(p: Publication, s: Style, pen: Pen) {
  const lines = (p.referenceLines ?? []).map((r) => ({ ...r, intercept: r.intercept ?? 0, color: r.color ?? s.ink, dash: pen.dash(r.dash ?? '4 3') }))
  const width = Math.max(0.5, s.line * 0.8)
  return {
    entries: lines.filter((r) => r.label?.trim()).map((r): Entry => ({ label: r.label!, color: r.color, mark: 'line', dash: r.dash, width })),
    draw(b: Box, to: Pen, x: Axis, y: Axis) {
      const curved = x.log || y.log
      const line = (r: { slope: number; intercept: number }) => along(x, x.lo, x.hi, curved).map((v) => [v, r.slope * v + r.intercept]).filter(([, w]) => !y.log || w > 0).map(([v, w]): Point => [b.x(v), b.y(w)])
      for (const r of lines) {
        const points = line(r)
        if (points.length > 1) to.path(points, b, r.color, width, r.dash)
      }
      if (s.legend !== 'none') return
      // Without a legend each label sits beside the upper end of its line.
      for (const r of lines) {
        if (!r.label?.trim()) continue
        let ends = line(r)
        if (curved) ends = ends.filter(([u, v]) => u >= b.left - 0.01 && u <= b.right + 0.01 && v >= b.top - 0.01 && v <= b.bottom + 0.01).filter((_, i, all) => i === all.length - 1 || i === Math.max(0, all.length - 9))
        if (ends.length < 2) continue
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
  /** Whether a point has a place on the axes, which zero has not on a log axis. */
  const xLog = o.xScale === 'log'
  const logY = (v: XYSeries) => !!(v.axis ? o.y2Scale : o.yScale)
  const shows = (s: XYSeries, [u, v]: Point) => (!xLog || u > 0) && (!logY(s) || v > 0)
  let y2: Axis | undefined
  let x: Axis = { lo: x0, hi: x1, title: o.xLabel, reverse: flip !== !!o.xReverse }
  let y: Axis = { lo: y0, hi: y1, title: o.yLabel, format, reverse: !!o.yReverse }
  if (!bars) {
    let left = Infinity, right = -Infinity
    const sides = { left: [Infinity, -Infinity], right: [Infinity, -Infinity] }
    for (const t of visible) t.points.forEach((point, i) => {
      if (!shows(t, point)) return
      const [u, v] = point, side = sides[t.axis ?? 'left'], from = starts.get(point) ?? 0
      let [a, b] = errorEnds(u, t.xErrors?.[i]), [c, d] = errorEnds(from + v, t.yErrors?.[i])
      // An error bar that reaches zero has no lower end on a log axis, and does not set its range.
      if (xLog && a <= 0) a = u
      if (logY(t) && c <= 0) c = v
      left = Math.min(left, a)
      right = Math.max(right, b)
      side[0] = Math.min(side[0], isStacked(t, o) ? 0 : c)
      side[1] = Math.max(side[1], d)
    })
    // The limits of agreement belong to the plot, also where no difference reaches them.
    for (const t of visible) if (t.agreement) {
      const { limits: [low, high], ci } = agreement(t.points.map((q) => q[1]))
      const band = t.agreement.ci !== false
      const [foot, top] = [Math.min(sides.left[0], band ? ci.lower[0] : low), Math.max(sides.left[1], band ? ci.upper[1] : high)]
      // Room for the statistics, which would hide a limit otherwise.
      const box = t.agreement.box ?? 'inside-top', room = box === false ? 0 : (top - foot) * 0.3
      sides.left = [box && box.includes('bottom') ? foot - room : foot, box && box.includes('top') ? top + room : top]
    }
    const [lo, hi] = sides.left
    check(lo <= hi, 'no values above zero for a log axis')
    const pad = o.view === 'scatter'
    if (o.xScale === 'time' && left === right) {
      left -= 43200000
      right += 43200000
    }
    check(!equal || !o.xScale === !o.yScale, 'equal axes need the same scale on X and Y')
    const across: Reach = { log: xLog, lo: left, hi: right, min: o.xMin, max: o.xMax, pad, round: pad && !o.xStep && !o.xTicks && o.xScale !== 'time' }
    const up: Reach = { log: !!o.yScale, lo, hi, min: o.yMin, max: o.yMax, pad, round: !o.yStep && !o.yTicks }
    const [a, b] = equal ? [together(across, up), together(across, up)] : [reach(across), reach(up)]
    x = { ...x, lo: a[0], hi: a[1] }
    y = { ...y, lo: b[0], hi: b[1] }
    const off = offLog(visible, o)
    const noted = (title = '', n: number) => (n ? `${title} (${n} at or below zero not shown)`.trim() : title || undefined)
    const decades = { log: true, auto: 'decades' as const }
    if (xLog) x = { ...x, ...decades, title: noted(o.xLabel, off.x) }
    if (o.yScale) y = { ...y, ...decades, title: noted(o.yLabel, off.y) }
    if (visible.some((v) => v.axis)) {
      const [from, to] = sides.right
      check(from <= to, 'no values above zero for the log right axis')
      const [a, b] = reach({ log: !!o.y2Scale, lo: from, hi: to, min: o.y2Min, max: o.y2Max, pad })
      y2 = { lo: a, hi: b, title: noted(o.y2Label, off.y2), reverse: !!o.y2Reverse, ...(o.y2Scale ? decades : {}) }
    }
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
  if (o.xScale === 'time') x.auto = 'time'
  /** The readings behind the bars at one place, in the order of the series. */
  const under = (v: number) => {
    if (!o.showN) return ''
    const counts = visible.filter((s) => s.counts).map((s) => s.counts![s.points.findIndex((q) => q[0] === v)])
    return counts.some((n) => n != null) ? ` (${nText(counts.map((n) => n ?? '–'))})` : ' (none)'
  }
  if (o.categories) {
    x.category = true
    x.fixed = sorted.map((v) => ({ value: v, label: o.categories![v] + under(v) }))
  } else if (bars && !x.fixed && !x.auto && sorted.length <= 12) x.fixed = numbers(sorted.filter((v) => v >= x.lo && v <= x.hi)).map((t) => ({ ...t, label: t.label + under(t.value) }))

  // One scale of colours for the counts of cells or the values of points.
  const ratio = Math.max(0.2, Math.min(5, equal ? 1 : p.aspect?.mode === 'panel' ? 1 / p.aspect.ratio : p.aspect?.mode === 'units' ? (p.aspect.ratio * (y.hi - y.lo)) / (x.hi - x.lo)
    : p.heightMm && p.widthMm ? p.heightMm / p.widthMm : o.height / o.width))
  const clouds = new Map(visible.flatMap((v) => (v.density ? [[v, densityCells(v.points, v.density, x, v.axis ? y2! : y, ratio)] as const] : [])))
  const counted = clouds.size > 0, valued = visible.filter((v) => v.colorValues)
  let colours: ReturnType<typeof colorScale> | undefined, bar: ColourBar | undefined
  if (counted || valued.length) {
    const c = o.colorScale ?? {}
    const values = counted ? [...clouds.values()].flatMap((cells) => cells.map((cell) => cell.count)) : valued.flatMap((v) => v.colorValues!.filter((n) => n !== null))
    check(values.length, counted ? 'no measurements inside the selected range' : 'no values for the colour scale')
    colours = colorScale(c, values, counted)
    const { lo, hi, log, color, under, over } = colours
    const axis: Axis = { lo, hi, title: c.label ?? (counted ? 'Count' : undefined) }
    if (log) Object.assign(axis, { log, auto: 'decades' })
    // Counts have no halves.
    if (counted && hi <= 5) axis.fixed = numbers([0, 1, 2, 3, 4, 5].filter((n) => n >= lo && n <= hi))
    if (c.bar !== false) bar = { axis, color, under, over, ...(counted ? { counts: true } : {}) }
  }
  const unvalued = '#b3b3b3'
  // The legend shows a colour from the scale. The middle of a two-sided one is nearly white.
  const at = o.colorScale?.palette && twoSided.includes(o.colorScale.palette) ? 0.85 : 0.5
  const middle = colours && colours.color(colours.log ? colours.lo * (colours.hi / colours.lo) ** at : colours.lo + (colours.hi - colours.lo) * at)

  const styles = visible.map((v) => {
    const { color, dash } = seriesStyle(dashOf(v, o), series.indexOf(v))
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
  const agreed = visible.flatMap((v, i) => (v.agreement ? [{ v, a: v.agreement, color: v.agreement.color ?? (visible.length > 1 ? styles[i].color : s.ink), result: agreement(v.points.map((q) => q[1])) }] : []))
  for (const { v, a, result } of agreed) {
    if (a.box === false) continue
    const { lines } = agreementText(result, /%/.test(unitOf(o.yLabel ?? '').unit) ? ' %' : '')
    boxes.set(a.box ?? 'auto', [...(boxes.get(a.box ?? 'auto') ?? []), agreed.length > 1 ? [v.name, ...lines] : lines])
  }
  // The counts of points stand with the names in the legend, or in the plot where there is no legend.
  const tallies = o.showN && !bars ? visible.map((v) => nText([readingsOf(v, v.points.flatMap((q, i) => (shows(v, q) ? [i] : [])))])) : undefined
  const inLegend = !!tallies && visible.length > 1 && s.legend !== 'none' && !s.shared
  if (tallies && !inLegend && !(visible.length === 1 && fits.some(({ fit }) => fit.box !== false && (!fit.show || fit.show.includes('n')))))
    boxes.set('auto', [...(boxes.get('auto') ?? []), visible.length > 1 ? visible.map((v, i) => `${v.name}: ${tallies[i]}`) : tallies])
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
      const ink = v.colors?.[j] ?? styles[i].color
      if (v.hatch) pen.hatched(corner4(bx, by, bw, bh), ink, v.hatch)
      else pen.rect(bx, by, bw, bh, ink)
      if (v.yErrors?.[j] != null) whisker(pen, b, flip ? by + bh / 2 : bx + bw / 2, errorEnds(value, v.yErrors[j]), s.ink, flip)
      for (let k = 0; k <= 10; k++) pen.busy.push([bx + (bw * k) / 10, by], [bx + bw / 2, by + (bh * k) / 10])
      if (!o.dataLabels || total < y.lo || total > y.hi) return
      const reach = errorEnds(value, v.yErrors?.[j])[value < 0 ? 0 : 1], tip = held(reach)
      const text = show(value), w = textWidth(text, pen.type)
      // Away from zero, which is to the left or down on some axes.
      const way = (value < 0 ? -1 : 1) * (flip ? 1 : -1) * (y.reverse ? -1 : 1)
      const beside = flip ? tip + way * (w / 2 + s.size * 0.35) : bx + bw / 2
      for (const t of [-0.5, 0, 0.5]) pen.busy.push([beside + t * w, flip ? by + bh / 2 : tip + way * 0.7 * s.size])
      if (o.stacked) {
        if (bw < w + 2 || bh < s.size * 1.2) return
        pen.rect(bx + (bw - w) / 2 - 1, by + bh / 2 - s.size * 0.55, w + 2, s.size * 1.1, paper)
        pen.text(text, bx + bw / 2, by + bh / 2 + s.size * 0.35)
      } else if (flip) pen.text(text, tip + way * s.size * 0.35, by + bh / 2 + s.size * 0.35, { anchor: way < 0 ? 'end' : 'start' })
      else pen.text(text, bx + bw / 2, way > 0 ? tip + s.size : tip - s.size * 0.35, { room: Math.max(bw, (gap * along) / (x.hi - x.lo) / group) })
    }))
    if (y.lo < 0 && y.hi > 0) {
      if (flip) pen.line(amount(0), b.top, amount(0), b.bottom, s.ink)
      else pen.line(b.left, amount(0), b.right, amount(0), s.ink)
    }
  }

  return {
    x: across, y: up, y2, bar, shape: 1.5, grid: { x: grid && !across.category, y: grid && !up.category },
    boxes: [...boxes].map(([spot, blocks]) => ({ spot, blocks })),
    entries: [
      ...visible.flatMap((v, i): Entry[] => {
        const { draw, color, dash } = styles[i]
        const name = v.name + (inLegend ? ` (${tallies![i]})` : '') + (v.axis ? ' (right axis)' : '')
        if (isStacked(v, o)) return [{ label: name, color, mark: 'bar', opacity: v.opacity, ...(v.hatch ? { hatch: v.hatch } : {}) }]
        const fit = fits.find((f) => f.v === v)
        const dots = { shape: v.marker, open: v.open, size: v.markerSizePt, opacity: v.opacity }
        if (bars) return [{ label: v.name, color, dash, mark: 'bar', dots: !!v.marker, ...dots, ...(v.hatch ? { hatch: v.hatch } : {}) }]
        if (v.density) return [{ label: name, color: middle!, mark: 'bar' }, ...(fit ? [{ label: fit.fit.label?.trim() || fitNames[fit.fit.method] + ' fit', color: fit.color, dash: fit.dash, mark: 'line' as const, width: fit.width }] : [])]
        // A fit in the look of its series shares the entry, as one line through the marker.
        const own = fit && (fit.fit.label?.trim() || fit.fit.color || fit.dash || draw !== 'points' || v.colorValues)
        const entry: Entry = { label: name, color: v.colorValues && draw === 'points' ? middle! : color, dash: v.fit ? '' : dash, mark: draw !== 'points' || (fit && !own) ? 'line' : 'dot', dots: draw === 'both' || !!fit, ...dots }
        if (v.lineWidthPt) entry.width = v.lineWidthPt
        return own ? [entry, { label: fit.fit.label?.trim() || (visible.length > 1 ? v.name + ', ' : '') + fitNames[fit.fit.method] + ' fit', color: fit.color, dash: fit.dash, mark: 'line', width: fit.width }] : [entry]
      }),
      ...(valued.some((v) => v.colorValues!.includes(null)) ? [{ label: 'No value', color: unvalued, mark: 'dot' as const, shape: valued[0].marker, open: valued[0].open, size: valued[0].markerSizePt }] : []),
      ...shades.filter((v) => v.label?.trim()).map((v): Entry => ({ label: v.label!, color: v.color, mark: 'fill', opacity: v.opacity, ...(v.hatch ? { hatch: v.hatch } : {}) })),
      ...refs.entries,
    ],
    paint(b, pen) {
      for (const v of shades) {
        const upright = (v.axis === 'x') !== flip
        const axis = v.axis === 'x' ? x : y, at = upright ? b.x : b.y
        const from = Math.max(axis.lo, v.from ?? axis.lo), to = Math.min(axis.hi, v.to ?? axis.hi)
        if (to <= from) continue
        const [near, far] = [at(from), at(to)].sort((m, n) => m - n)
        const [l, t, w, h] = upright ? [near, b.top, far - near, b.bottom - b.top] : [b.left, near, b.right - b.left, far - near]
        pen.rect(l, t, w, h, v.color, v.opacity)
        if (v.hatch) pen.hatch(corner4(l, t, w, h), v.color, v.hatch)
      }
      if (bars) drawBars(b, pen)
      else {
        // Cells cover what is behind them, so they come before every line.
        for (const { v } of drawn) if (v.density) drawCells(pen, clouds.get(v)!, b, colours!.color)
        refs.draw(b, pen, x, y)
        const spans = fits.map((f) => {
          const xs = f.v.points.map((t) => t[0]).filter((v) => !x.log || v > 0)
          const from = Math.max(x.lo, xs.reduce((a, v) => Math.min(a, v), Infinity)), to = Math.min(x.hi, xs.reduce((a, v) => Math.max(a, v), -Infinity))
          return { ...f, from, to }
        })
        for (const { v, fit, result, color, from, to } of spans) {
          if (!fit.band || to <= from) continue
          const axis = v.axis ? y2! : y
          const held = (n: number) => (v.axis ? b.y2 : b.y)(Math.max(axis.lo, Math.min(axis.hi, n)))
          const band = !x.log && !axis.log && !result.space ? fitBand(result, from, to) : fitBandAt(result, along(x, from, to, true))
          pen.area([...band.map(([u, low]): Point => [b.x(u), held(low)]), ...band.map(([u, , high]): Point => [b.x(u), held(high)]).reverse()], color, 0.18)
        }
        let marks = clouds.size
        for (const { a, color, result: { bias, limits, ci } } of agreed) {
          const held = (n: number) => b.y(Math.max(y.lo, Math.min(y.hi, n)))
          if (a.ci !== false) for (const [low, high] of [ci.lower, ci.bias, ci.upper]) pen.rect(b.left, Math.min(held(high), held(low)), b.right - b.left, Math.abs(held(low) - held(high)), color, 0.13)
          pen.path([[b.left, b.y(bias)], [b.right, b.y(bias)]], b, color, s.line)
          for (const n of limits) pen.path([[b.left, b.y(n)], [b.right, b.y(n)]], b, color, s.line * 0.8, pen.dash('4 3'))
          if (y.lo < 0 && y.hi > 0) pen.path([[b.left, b.y(0)], [b.right, b.y(0)]], b, s.ink, s.rule, pen.dash('1 2'))
        }
        const areas = visible.filter((v) => isStacked(v, o))
        for (const v of areas) {
          const { color } = styles[visible.indexOf(v)]
          const ends = v.points.map((q): [number, number, number] => { const from = starts.get(q) ?? 0; return [q[0], from, from + q[1]] })
          const cut = clipX(ends, x.lo, x.hi)
          if (cut.length < 2) continue
          const held = (n: number) => b.y(Math.max(y.lo, Math.min(y.hi, n)))
          const top = cut.map(([u, , t]): Point => [b.x(u), held(t)])
          const shape = [...cut.map(([u, f]): Point => [b.x(u), held(f)]), ...top.slice().reverse()]
          pen.area(shape, v.hatch ? tint(color, 0.25) : color, v.opacity ?? 1)
          if (v.hatch) pen.hatch(shape, color, v.hatch)
          // A white line parts the areas, also in grey.
          if (v !== areas[areas.length - 1]) pen.path(top, b, paper, 0.5)
          marks++
        }
        const inside = ([u, v]: Point) => u >= b.left - 0.01 && u <= b.right + 0.01 && v >= b.top - 0.01 && v <= b.bottom + 0.01
        for (const { v, color } of drawn) if (v.band && v.yErrors) {
          const axis = v.axis ? y2! : y, up = v.axis ? b.y2 : b.y
          const held = (n: number) => up(Math.max(axis.lo, Math.min(axis.hi, n)))
          let run: { at: number; ends: [number, number] }[] = []
          const shade = () => {
            const shape = [...run.map((t): Point => [t.at, held(t.ends[0])]), ...run.map((t): Point => [t.at, held(t.ends[1])]).reverse()]
            if (run.length > 1) pen.area(shape, color, 0.2)
            if (run.length > 1 && v.hatch) pen.hatch(shape, color, v.hatch)
            run = []
          }
          v.points.forEach(([u, w], j) => {
            const error = v.yErrors![j]
            if (error == null || u < x.lo || u > x.hi || !shows(v, [u, w])) shade()
            else run.push({ at: b.x(u), ends: errorEnds(w, error) })
          })
          shade()
        }
        for (const { v, color, dash, draw } of drawn) {
          if (v.density || isStacked(v, o)) continue
          const axis = v.axis ? y2! : y, up = v.axis ? b.y2 : b.y
          const points = v.points.map(([a, c]): Point => [b.x(a), up(c)])
          const tint = (j: number) => { const n = v.colorValues?.[j]; return !v.colorValues ? color : n == null ? unvalued : colours!.color(n) }
          const dots = (from: number, to: number) => {
            for (let j = from; j < to; j++) if (inside(points[j])) {
              pen.dot(...points[j], tint(j), v.marker, v.open, { size: v.markerSizePt, opacity: v.opacity })
              marks++
            }
          }
          v.points.forEach((point, j) => {
            if (!inside(points[j])) return
            // On a log axis a bar that reaches zero runs to the edge, without a cap.
            const reached = ([from, to]: [number, number], axis: Axis): [number, number] => [axis.log && from <= 0 ? axis.lo / 10 : from, to]
            if (v.xErrors?.[j] != null) whisker(pen, b, points[j][1], reached(errorEnds(point[0], v.xErrors[j]), x), tint(j), true)
            if (v.yErrors?.[j] != null && !v.band) whisker(pen, b, points[j][0], reached(errorEnds(point[1], v.yErrors[j]), axis), tint(j), false, up)
          })
          if (draw === 'points') {
            dots(0, points.length)
            continue
          }
          let start = 0
          for (let j = 1; j <= points.length; j++) {
            const on = shows(v, v.points[j - 1])
            if (j < points.length && on && shows(v, v.points[j]) && (!o.maxGap || Math.abs(v.points[j][0] - v.points[j - 1][0]) <= o.maxGap)) continue
            if (!on) {
              start = j
              continue
            }
            if (j === start + 1) dots(start, j)
            else if (pen.path(points.slice(start, j), b, color, v.lineWidthPt ?? s.line, dash)) marks++
            start = j
          }
          if (draw === 'both') dots(0, points.length)
        }
        for (const { v: own, result: r, color, dash, width, from, to } of spans) {
          if (to <= from) continue
          const log = logY(own), up = own.axis ? b.y2 : b.y
          const line = along(x, from, to, !!(x.log || log || r.space)).map((v): Point => [v, fitted(r, v)]).filter(([, w]) => !log || w > 0)
          if (line.length > 1) pen.path(line.map(([v, w]): Point => [b.x(v), up(w)]), b, color, width, dash)
        }
        check(marks, 'no measurements inside the selected range')
        for (const v of visible) {
          const up = v.axis ? b.y2 : b.y, axis = v.axis ? y2! : y
          let off = 0, cut = 0
          v.points.forEach((q, j) => {
            if (!shows(v, q)) return
            const top = isStacked(v, o) ? (starts.get(q) ?? 0) + q[1] : q[1]
            if (!inside([b.x(q[0]), up(top)])) return void off++
            const [c, d] = errorEnds(q[1], v.yErrors?.[j]), [e, f] = errorEnds(q[0], v.xErrors?.[j])
            if ((v.yErrors?.[j] != null && (c < axis.lo || d > axis.hi)) || (v.xErrors?.[j] != null && (e < x.lo || f > x.hi))) cut++
          })
          const drawnLine = drawOf(v, o.view) === 'line' || isStacked(v, o)
          if (off) pen.tell(drawnLine ? 'advice' : 'problem', 'outside', `${off} of ${v.points.length} points of “${plainText(v.name)}” lie outside the axes and are not shown. Widen the limits, or say so in the caption.`)
          if (cut) pen.tell('advice', 'error-bars', `${cut} error ${cut > 1 ? 'bars' : 'bar'} of “${plainText(v.name)}” ${cut > 1 ? 'end outside the axes and are' : 'ends outside the axes and is'} cut.` + (axis.log ? ' On a log axis a bar that reaches zero has no end.' : ''))
          if (v.points.length > 1500 && !v.density && !v.opacity && !drawnLine) pen.tell('advice', 'crowded', `“${plainText(v.name)}” has ${v.points.length} points, which hide each other. Draw them as cells, or make them transparent.`)
        }
        const [across, rise] = [unitOf(plainText(o.xLabel ?? '')).unit, unitOf(plainText(o.yLabel ?? '')).unit]
        if (across && across === rise && !!x.log === !!y.log && !agreed.length && !/^[–—-]$/.test(across)) {
          const per = (length: number, axis: Axis) => length / (axis.log ? Math.log10(axis.hi / axis.lo) : axis.hi - axis.lo)
          const ratio = per(b.right - b.left, x) / per(b.bottom - b.top, y)
          if (Math.abs(Math.log(ratio)) > 0.1) pen.tell('advice', 'unequal-axes', `X and Y are both in ${across}, but the same distance is ${Number(Math.max(ratio, 1 / ratio).toPrecision(2))} times as long on ${ratio > 1 ? 'X' : 'Y'}. For a comparison of two methods choose the 1:1 shape.`)
        }
      }
      if (visible.length > 1 && s.legend === 'none' && !s.shared) pen.tell('advice', 'legend', `${visible.length} series and no legend. Show it, or name them in the caption.`)
      const notes = o.annotations ?? []
      uprights(pen, b, notes.filter((n) => (n.axis === 'x') !== flip))
      for (const n of notes) {
        if ((n.axis === 'x') !== flip) continue
        const at = b.y(n.value)
        if (at < b.top - 0.01 || at > b.bottom + 0.01) continue
        pen.path([[b.left, at], [b.right, at]], b, n.color ?? s.ink, s.rule, pen.dash(n.dash ?? '4 3'))
        if (n.label.trim()) pen.note(n.label, b.right - s.size * 0.6, at - s.size * 0.45 < b.top + s.size ? at + s.size * 1.1 : at - s.size * 0.45, b, 'end')
      }
      const { inset } = o
      if (inset?.outline) {
        const { xMin, xMax, yMin, yMax } = inset.chart.options
        const [l, r] = [xMin!, xMax!].map((v) => Math.max(b.left, Math.min(b.right, b.x(v)))).sort((m, n) => m - n), [foot, top] = [yMin!, yMax!].map((v) => Math.max(b.top, Math.min(b.bottom, b.y(v)))).sort((m, n) => n - m)
        if (r > l && foot > top) pen.path([[l, top], [r, top], [r, foot], [l, foot], [l, top]], b, s.ink, s.rule)
      }
      const named = visible.flatMap((v) => (v.labels ?? []).flatMap(({ point, text, side }) => {
        const [u, w] = v.points[point], [px, py] = [b.x(u), (v.axis ? b.y2 : b.y)(w)]
        return text.trim() && px >= b.left && px <= b.right && py >= b.top && py <= b.bottom ? [{ x: px, y: py, text, side, size: v.markerSizePt }] : []
      }))
      if (named.length) pen.labels(named, b)
    },
  }
}

