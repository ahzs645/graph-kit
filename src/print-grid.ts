/** Panels of any kind on one page, with their plot areas in line. */
import type { Extent, Grid, PlainFigure } from './analysis.js'
import { scale, type Axis } from './print-axes.js'
import { drawLegend, engine, heading, legendRows, nextLabel, rowsHeight, shapedHeight, source, wantedSpot, type Engine, type Entry, type Frame, type Plan } from './print-layout.js'
import { Pen, pt, type Style } from './print-pen.js'
import type { Publication, PublicationLegend } from './publication.js'
import { check } from './report-core.js'
import { colourFindings } from './report-check.js'
import { plainText } from './rich-text.js'
import { textWidth, wrapText, type Type } from './report-text.js'

export interface PanelArt {
  p: Publication
  s: Style
  /** A plot with two axes. */
  frame?: Frame
  /** Anything else, drawn to a width. */
  block?: (width: number) => { pen: Pen; height: number }
}
/** Draw one panel's figure, at chosen limits when it shares an axis. */
export type MakePanel = (figure: PlainFigure, limits?: { x?: Extent; y?: Extent }) => PanelArt
interface Cell extends PanelArt {
  figure: PlainFigure
  row: number
  column: number
  span: number
  label: string
  title?: string
  pen: Pen
  sheet: Engine
}
interface Group {
  cells: Cell[]
  range?: Extent
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** Panels fill the rows from the left. One that does not fit in what is left of a row starts the next. */
export function gridPlaces(panels: readonly { span?: number }[], columns: number) {
  let row = 0, column = 0
  return panels.map(({ span = 1 }) => {
    if (column + span > columns) {
      row++
      column = 0
    }
    const at = { row, column, span }
    column += span
    return at
  })
}

export function layoutGrid(grid: Grid, p: Publication, s: Style, type: Type, make: MakePanel) {
  const { size, width: W } = s
  const { columns } = grid
  // Many narrow plots need headings on several lines, a smaller space between them, and labels that give way.
  const dense = columns > 6 || grid.axisTitles === 'outer'
  const gap = pt(grid.gapMm ?? (columns > 6 ? 1 : 3))
  const page = new Pen(s, type)
  const inset = Math.max(s.rule, 1)
  const places = gridPlaces(grid.panels, columns)
  const cells = grid.panels.map((panel, i): Cell => {
    const art = make(panel.figure)
    return {
      ...art, ...places[i], figure: panel.figure, title: panel.title,
      label: panel.figure.publication?.panelLabel ?? (p.panelLabel ? nextLabel(p.panelLabel, i) : ''),
      pen: new Pen(art.s, type), sheet: engine(art.s, type, art.p.aspect ?? { mode: 'free' }, W / columns * places[i].span),
    }
  })
  share(grid, cells, make)
  for (const c of cells) if (c.frame) {
    c.frame.heading = c.title ?? c.frame.heading
    if (dense) c.frame.wrapHeading = true
  }
  const once = { x: '', y: '' }
  if (grid.axisTitles === 'outer') for (const side of ['x', 'y'] as const) {
    const axes = cells.map((c) => c.frame?.[side])
    // Blocks, and plots with titles of their own, keep a title on each.
    if (!axes.every((a) => a?.title?.trim() && a.title === axes[0]!.title)) continue
    once[side] = axes[0]!.title!
    for (const a of axes) a!.once = true
  }

  // One legend for the figure lists every distinct entry once, in the order of the panels.
  const common: Entry[] = []
  if (grid.legend && grid.legend !== 'each')
    for (const e of cells.flatMap((c) => c.frame?.entries ?? [])) if (!common.some((o) => JSON.stringify(o) === JSON.stringify(e))) common.push(e)
  if (grid.legend === 'auto' && common.length < 2) common.length = 0
  const bottom = grid.legend === 'bottom' || grid.legend === 'auto'
  const side = common.length && grid.legend === 'right' ? legendRows(common, W * 0.3, true, type) : undefined
  const band = common.length && !side ? legendRows(common, W - 2 * inset, false, type) : undefined
  const margin = once.y ? s.titleSize * 1.2 + size * 0.4 : 0
  const room = W - margin - (side ? side.width + size * 1.4 : 0)
  const xTitle = once.x ? wrapText(once.x, room, type, s.titleSize, 3) : []
  const foot = xTitle.length ? xTitle.length * s.titleSize * 1.2 + size * 0.3 : 0

  let top = inset
  if (s.title) top = heading(page, grid, top)
  if (band && grid.legend === 'top') {
    drawLegend(page, band, inset, top)
    top += band.height + size * 0.6
  }
  const start = top
  const rows = Math.max(...places.map((q) => q.row)) + 1
  const weights = Array.isArray(grid.widths) ? grid.widths as number[] : Array.from({ length: columns }, (_, c) => {
    if (grid.widths !== 'match') return 1
    // Plots of one row are equally tall when they are as wide as their shapes ask for.
    const { p: own, frame } = cells.find((q) => q.column === c && q.span === 1 && q.frame) ?? {}
    return own?.aspect?.mode === 'panel' ? own.aspect.ratio : own?.aspect?.mode === 'equal' ? 1 : (frame?.shape ?? 1)
  })
  const inRow = (r: number) => cells.filter((c) => c.row === r)

  function settled(spots: PublicationLegend[]) {
    let sizes = cells.map(({ frame, span }) => { const pw = ((room - columns * 5 * size) / columns) * span; return { pw, ph: frame ? Math.max(pw / frame.shape, rowsHeight(frame, size)) : 0 } })
    let plans: (Plan | undefined)[] = [], blocks: ({ pen: Pen; height: number } | undefined)[] = []
    let lefts: number[] = [], rights: number[] = [], widths: number[] = [], heights: { above: number; ph: number; tall: number }[] = []
    for (let round = 0; round < 5; round++) {
      plans = cells.map((c, i) => c.frame && c.sheet.measure(c.frame, c.label, spots[i], sizes[i].pw, sizes[i].ph))
      lefts = Array.from({ length: columns }, (_, k) => Math.max(0, ...cells.map((c, i) => (c.column === k ? (plans[i]?.left ?? 0) : 0))))
      rights = Array.from({ length: columns }, (_, k) => Math.max(0, ...cells.map((c, i) => (c.column + c.span - 1 === k ? (plans[i]?.right ?? 0) : 0))))
      const free = room - sum(lefts) - sum(rights) - gap * (columns - 1)
      widths = weights.map((w) => (free * w) / sum(weights))
      check(Math.min(...widths) >= size * (dense ? 2.5 : 4), `the printed width leaves no room for ${columns} columns of plots`)
      const across = (c: Cell) => {
        let pw = widths[c.column]
        for (let k = c.column + 1; k < c.column + c.span; k++) pw += rights[k - 1] + gap + lefts[k] + widths[k]
        return pw
      }
      blocks = cells.map((c) => {
        if (!c.block) return undefined
        return c.block(lefts[c.column] + across(c) + rights[c.column + c.span - 1])
      })
      const head = (c: Cell) => (c.label || c.title ? size * 1.5 : 0)
      // Shapes settle the height of a row. Plots without one of their own fill it.
      const shaped = cells.map((c) => c.frame && shapedHeight(c.p.aspect ?? { mode: 'free' }, c.frame, across(c)))
      const margins = Array.from({ length: rows }, (_, r) => {
        const own = cells.flatMap((c, i) => (c.row === r && plans[i] ? [plans[i]!] : []))
        return { above: Math.max(0, ...own.map((q) => q.above)), below: Math.max(0, ...own.map((q) => q.below)) }
      })
      const blockRow = (r: number) => Math.max(0, ...cells.map((c, i) => (c.row === r && blocks[i] ? blocks[i]!.height + head(c) : 0)))
      const settledRows = Array.from({ length: rows }, (_, r) => {
        const fixed = cells.flatMap((c, i) => (c.row === r && shaped[i] !== undefined ? [shaped[i]!] : []))
        const least = Math.max(0, ...inRow(r).map((c) => (c.frame ? rowsHeight(c.frame, size) : 0)))
        if (fixed.length) return Math.max(...fixed, least)
        if (!inRow(r).some((c) => c.frame)) return 0
        const own = inRow(r).flatMap((c) => (c.frame && c.p.heightMm !== undefined ? [pt(c.p.heightMm) - margins[r].above - margins[r].below] : []))
        if (own.length) {
          check(Math.max(...own) >= size * 3, `the printed height leaves no room for the plots of row ${r + 1}`)
          return Math.max(...own, least)
        }
        return undefined
      })
      const loose = settledRows.filter((v) => v === undefined).length
      let each: number | undefined
      if (s.height !== undefined && loose) {
        const used = sum(settledRows.map((v, r) => (v === undefined ? margins[r].above + margins[r].below : Math.max(v + margins[r].above + margins[r].below, blockRow(r)))))
        each = (s.height - start - inset - (band && bottom ? band.height + size * 0.6 : 0) - foot - gap * (rows - 1) - used) / loose
        check(each >= size * 3, 'the printed height leaves no room for the plots')
      }
      heights = settledRows.map((v, r) => {
        const natural = () => Math.max(...inRow(r).map((c) => (c.frame ? Math.max(across(c) / c.frame.shape / (0.5 + c.span / 2), rowsHeight(c.frame, size), dense ? size * 7 : 0) : 0)))
        const ph = v ?? each ?? natural()
        return { above: margins[r].above, ph, tall: Math.max(ph + margins[r].above + margins[r].below, blockRow(r)) }
      })
      sizes = cells.map((c, i) => ({ pw: across(c), ph: shaped[i] ?? heights[c.row].ph }))
      plans = plans.map((q, i) => q && { ...q, left: lefts[cells[i].column], right: rights[cells[i].column + cells[i].span - 1] })
    }
    return { plans, blocks, sizes, lefts, rights, widths, heights }
  }

  const wanted = cells.map((c): PublicationLegend => (common.length || !c.frame ? 'none' : wantedSpot(c.frame, c.s)))
  const auto = wanted.includes('auto')
  const trial = settled(wanted.map((w) => (w === 'auto' ? 'none' : w)))
  const spots = wanted.map((w, i) => (w === 'auto' ? cells[i].sheet.freeSpot(cells[i].frame!, trial.sizes[i]) : w))
  const { plans, blocks, sizes, lefts, rights, widths, heights } = auto ? settled(spots) : trial
  const starts = widths.map((_, k) => margin + sum(widths.slice(0, k)) + sum(lefts.slice(0, k)) + sum(rights.slice(0, k)) + gap * k)
  const tops = heights.map((_, r) => start + sum(heights.slice(0, r).map((h) => h.tall)) + gap * r)

  // The last number under one plot gives way to the first under the next.
  if (dense) cells.forEach((c, i) => {
    const next = cells.findIndex((d) => d.row === c.row && d.column === c.column + c.span), [p, q] = [plans[i]?.x, plans[next]?.x]
    if (!c.frame || !p || !q || c.frame.x.bare || cells[next].frame!.x.bare || p.turned || q.turned) return
    const ends = (k: number, x: typeof p) => {
      const at = scale(cells[k].frame!.x, 0, sizes[k].pw), left = starts[cells[k].column] + plans[k]!.left
      return x.ticks.flatMap((t, j) => (x.shown[j] ? [{ j, at: left + at(t.value), half: Math.max(...x.lines[j].map((l) => textWidth(l, type))) / 2 }] : [])).sort((a, b) => a.at - b.at)
    }
    const mine = ends(i, p), first = ends(next, q)[0], last = mine[mine.length - 1]
    if (first && mine.length > 1 && last.at + last.half + size * 0.4 > first.at - first.half) p.shown = p.shown.map((v, j) => v && j !== last.j)
  })

  const named = (c: Cell) => c.label || 'panel ' + (cells.indexOf(c) + 1)
  for (const v of colourFindings(common)) page.found.push(v)
  const twice = [...new Set(common.map((e) => e.label).filter((l, i, all) => all.indexOf(l) !== i))]
  for (const name of twice) page.tell('problem', 'legend', `“${plainText(name)}” looks different from panel to panel, so the legend lists it twice. Give it one colour, marker and dash.`)
  cells.forEach((c, i) => {
    const x = starts[c.column], y = tops[c.row]
    if (c.frame) {
      const q = plans[i]!
      const plotTop = y + heights[c.row].above
      const box = c.sheet.area(c.frame, { left: x + q.left, top: plotTop }, sizes[i])
      c.sheet.draw(c.pen, c.frame, q, box, spots[i], plotTop - q.above, x + q.left + sizes[i].pw + q.right)
      for (const v of c.pen.found) v.panel ??= named(c)
      page.join(c.pen)
      return
    }
    const block = blocks[i]!
    let at = y
    if (c.label || c.title) {
      if (c.label) page.text(c.label, x + 1, y + size * 1.05, { anchor: 'start', bold: true })
      if (c.title) page.text(c.title, x + 1 + (c.label ? textWidth(c.label + ' ', type, size, true) + size * 0.2 : 0), y + size * 1.05, { anchor: 'start' })
      at += size * 1.5
    }
    for (const v of block.pen.found) v.panel ??= named(c)
    page.embed(block.pen, x, at)
  })
  top = tops[rows - 1] + heights[rows - 1].tall
  if (once.y) {
    const from = Math.min(...cells.map((c) => tops[c.row] + heights[c.row].above)), to = tops[rows - 1] + heights[rows - 1].above + heights[rows - 1].ph
    page.text(once.y, inset + s.titleSize * 0.85, (from + to) / 2, { size: s.titleSize, angle: -90, room: to - from })
  }
  xTitle.forEach((l, k) => {
    const from = starts[0] + lefts[0], to = starts[columns - 1] + lefts[columns - 1] + widths[columns - 1]
    page.text(l, (from + to) / 2, top + size * 0.3 + s.titleSize * (0.95 + k * 1.2), { size: s.titleSize, room: to - from })
  })
  top += foot
  if (side) drawLegend(page, side, margin + room + size * 1.4, start + heights[0].above)
  if (band && bottom) {
    drawLegend(page, band, inset, top + size * 0.6)
    top += band.height + size * 0.6
  }
  if (s.title && grid.source) top = source(page, grid.source, top)
  return { pen: page, height: top + inset, cells: cells.map((c) => ({ frame: c.frame, label: c.label })) }
}

/** Give the panels of a column one X range and those of a row one Y range, and keep the labels of the outer ones. */
function share(grid: Grid, cells: Cell[], make: MakePanel) {
  if (!grid.shareX && !grid.shareY) return
  const plots = cells.filter((c) => c.frame)
  const groups = (on: boolean | 'all' | undefined, key: (c: Cell) => string): Group[] =>
    on ? [...new Set(plots.map(key))].map((k) => ({ cells: plots.filter((c) => key(c) === k) })) : []
  const sets = { x: groups(grid.shareX, (c) => c.column + '/' + c.span), y: groups(grid.shareY, (c) => String(c.row)) }
  const lines = { ...sets }
  // One range for all, still labelled at the foot of each column and the start of each row.
  for (const side of ['x', 'y'] as const) if (grid[side === 'x' ? 'shareX' : 'shareY'] === 'all') sets[side] = [{ cells: plots }]
  const of = (side: 'x' | 'y', c: Cell, from = sets) => from[side].find((g) => g.cells.includes(c))
  const name = (c: Cell) => 'panel ' + (c.label || cells.indexOf(c) + 1)
  for (const side of ['x', 'y'] as const) {
    const letter = side.toUpperCase()
    for (const { cells: some } of sets[side]) {
      const [first, ...rest] = some
      const a = first.frame![side]
      for (const c of rest) {
        const b = c.frame![side]
        const both = `${name(first)} and ${name(c)} share ${side === 'x' ? 'an X' : 'a Y'} axis and `
        check((a.title ?? '') === (b.title ?? ''), both + `need the same ${letter} axis title`)
        check(!a.log === !b.log && a.auto === b.auto, both + 'need the same kind of scale')
        check(!a.reverse === !b.reverse, both + 'have to run the same way')
        check(!a.category === !b.category && (!a.category || JSON.stringify(a.fixed) === JSON.stringify(b.fixed)), both + 'need the same groups')
      }
    }
  }
  // Equal axes tie an X range to a Y range, so ranges grow until all of them agree.
  const ranged = [...sets.x.map((g) => ({ g, side: 'x' as const })), ...sets.y.map((g) => ({ g, side: 'y' as const }))]
  for (const { g, side } of ranged) g.range = widest(g.cells.map((c) => c.frame![side]))
  for (let round = 0; round < plots.length; round++)
    for (const c of plots) {
      if (c.p.aspect?.mode !== 'equal') continue
      const tied = [of('x', c), of('y', c)].filter((g) => !!g)
      const range = widest([c.frame!.x, c.frame!.y, ...tied.map(({ range: r }) => ({ lo: r![0], hi: r![1] }))])
      for (const g of tied) g.range = range
    }
  for (const c of plots) {
    const equal = c.p.aspect?.mode === 'equal'
    const x = of('x', c)?.range ?? (equal ? of('y', c)?.range : undefined), y = of('y', c)?.range ?? (equal ? x : undefined)
    c.frame = make(c.figure, { x, y }).frame!
    const last = of('x', c, lines)?.cells.reduce((low, o) => (o.row > low.row ? o : low)), first = of('y', c, lines)?.cells[0]
    if (last && last !== c) c.frame.x.bare = true
    if (first && first !== c) c.frame.y.bare = true
  }
}
const widest = (axes: Pick<Axis, 'lo' | 'hi'>[]): Extent => [Math.min(...axes.map((a) => a.lo)), Math.max(...axes.map((a) => a.hi))]
