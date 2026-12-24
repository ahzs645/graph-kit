/** Named looks for figures: sizes, type, lines and colours. A style never holds data, limits, labels or notes, and
 * putting one on a figure leaves them alone. Pure data and validation, with no storage of its own. */
import { gridPlaces } from './print-grid.js'
import { colourDistances } from './report-check.js'
import { check, color, label, markerShapes, record, seriesStyle, type MarkerShape } from './report-core.js'
import { crossPlot, publicationFor, publicationTarget, publicationValue, readPublication, type Publication, type PublicationTarget } from './publication.js'
import { readFigure, renderChartSvg, type Figure } from './report.js'
import type { PlainFigure } from './analysis.js'
import { splitColumns, splitNames } from './report-split.js'
import { unitOf } from './report-units.js'
import { plainText } from './rich-text.js'
import type { XYChart } from './report-xy.js'

/** What a style decides for every figure. */
export const styleKeys = ['preset', 'widthMm', 'heightMm', 'fontSizePt', 'fontFamily', 'lineWidthPt', 'markerSizePt', 'frame', 'ticks', 'minorTicks', 'grid', 'legend', 'showTitle'] as const satisfies readonly (keyof Publication)[]
/** What only the settings of one kind of figure may hold, since it changes how a figure reads. */
export const styleTypeKeys = [...styleKeys, 'aspect', 'referenceLines', 'orientation'] as const satisfies readonly (keyof Publication)[]
export const styleTargets = ['line', 'scatter', 'bar', 'distribution', 'panels', 'histogram', 'box', 'matrix', 'radar', 'grid'] as const satisfies readonly PublicationTarget[]
export type StylePublication = Pick<Publication, (typeof styleKeys)[number]>
export type StyleTypePublication = Pick<Publication, (typeof styleTypeKeys)[number]>

/** The look of one thing, such as a site or a method, in every chart that names it. */
export interface NamedLook {
  /** Name of a series, group or category. Case, spacing and subscripts make no difference. */
  name: string
  color?: string
  /** For series drawn as points. */
  marker?: MarkerShape
  open?: boolean
}
export interface ChartStyle {
  kind: 'graph-kit-style'
  version: 1
  name: string
  note?: string
  publication: StylePublication
  /** Settings for one kind of figure, over the ones above. */
  byType?: Partial<Record<PublicationTarget, StyleTypePublication>>
  /** Widths the publisher takes. A figure keeps the one it has, or gets the next wider one. */
  widthsMm?: number[]
  /** Colours of series without a named look, in order. */
  palette?: string[]
  names?: NamedLook[]
}
export const styleLimits = { name: 80, note: 1000, names: 200, palette: 32, widths: 8, text: 200_000 } as const

/** Colours that readers with any common colour vision can tell apart, on white. Each pair is 12 or more apart in L*a*b*
 * to normal, protan, deutan and tritan sight. Only `high-contrast` also differs in grey. */
export const safePalettes = [
  // Okabe and Ito, jfly.uni-koeln.de/color, without its yellow, which is too light on white paper.
  { id: 'okabe-ito', name: 'Okabe–Ito', colors: ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#000000'] },
  // Paul Tol, Introduction to Colour Schemes, technical note SRON/EPS/TN/09-002.
  { id: 'tol-bright', name: 'Tol bright', colors: ['#4477aa', '#ee6677', '#228833', '#ccbb44', '#66ccee', '#aa3377'] },
  { id: 'tol-muted', name: 'Tol muted', colors: ['#332288', '#88ccee', '#117733', '#ddcc77', '#cc6677', '#aa4499', '#44aa99', '#999933', '#882255'] },
  { id: 'high-contrast', name: 'High contrast, also in grey', colors: ['#004488', '#bb5566', '#ddaa33'] },
] as const

const only = (raw: Record<string, unknown>, keys: readonly string[], what: string) => {
  for (const key of Object.keys(raw)) check(keys.includes(key), `${what} has no ${JSON.stringify(key.slice(0, 40))}`)
}
/** Names are matched as they read: SO_{4} is SO4, and case and spacing make no difference. */
export const nameKey = (name: string) => plainText(name).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

export function readNames(input: unknown): NamedLook[] {
  check(Array.isArray(input) && input.length <= styleLimits.names, `a style names up to ${styleLimits.names} things`)
  const out = input.map((entry): NamedLook => {
    const raw = record(entry)
    only(raw, ['name', 'color', 'marker', 'open'], 'a named look')
    const look: NamedLook = { name: label(raw.name).trim() }
    check(nameKey(look.name), 'a named look needs a name')
    if (raw.color !== undefined) look.color = color(raw.color).toLowerCase()
    if (raw.marker !== undefined) {
      check(markerShapes.includes(raw.marker as MarkerShape), 'unknown marker shape')
      look.marker = raw.marker as MarkerShape
    }
    if (raw.open !== undefined) {
      check(typeof raw.open === 'boolean', 'invalid open marker')
      if (raw.open) look.open = true
    }
    check(look.color || look.marker, `“${look.name.slice(0, 40)}” needs a colour or a marker`)
    return look
  })
  const twice = out.find((v, i) => out.findIndex((o) => nameKey(o.name) === nameKey(v.name)) !== i)
  check(!twice, `“${twice?.name.slice(0, 40)}” has two looks`)
  return out
}

const pickKeys = (raw: Record<string, unknown>, keys: readonly string[], what: string) => {
  for (const key of Object.keys(raw)) check(keys.includes(key), (styleTypeKeys as readonly string[]).includes(key) ? `${key} belongs to one kind of figure, so set it under byType` : `${what} cannot set ${JSON.stringify(key.slice(0, 40))}`)
  return raw
}
/** Rebuild a style from an allowlist. Anything damaged is refused with its reason. */
export function readStyle(input: unknown): ChartStyle {
  const raw = record(input)
  check(raw.kind === 'graph-kit-style', ['xy', 'distribution', 'grid', 'panels', 'box', 'histogram', 'matrix', 'radar'].includes(raw.kind as string) || raw.renderer === 'graph-kit' ? 'this file is a chart, not a chart style' : 'this file is not a chart style')
  check(raw.version === 1, 'this chart style was saved by a newer version')
  only(raw, ['kind', 'version', 'name', 'note', 'publication', 'byType', 'widthsMm', 'palette', 'names'], 'a style')
  const name = label(raw.name).trim()
  check(name && name.length <= styleLimits.name, `a style needs a name of up to ${styleLimits.name} letters`)
  const out: ChartStyle = { kind: 'graph-kit-style', version: 1, name, publication: readPublication(pickKeys(record(raw.publication), styleKeys, 'a style')) as StylePublication }
  if (raw.note !== undefined) {
    check(typeof raw.note === 'string' && raw.note.length <= styleLimits.note, 'the note of a style is too long')
    out.note = raw.note
  }
  if (raw.byType !== undefined) {
    const types = record(raw.byType)
    out.byType = {}
    for (const [target, value] of Object.entries(types)) {
      check(styleTargets.includes(target as PublicationTarget), 'unknown kind of figure ' + JSON.stringify(target.slice(0, 40)))
      out.byType[target as PublicationTarget] = readPublication(pickKeys(record(value), styleTypeKeys, 'a style'), target as PublicationTarget) as StyleTypePublication
    }
  }
  if (raw.widthsMm !== undefined) {
    check(Array.isArray(raw.widthsMm) && raw.widthsMm.length > 0 && raw.widthsMm.length <= styleLimits.widths, `a style lists 1 to ${styleLimits.widths} widths`)
    out.widthsMm = raw.widthsMm.map((w) => readPublication({ widthMm: w }).widthMm!).sort((a, b) => a - b)
  }
  if (raw.palette !== undefined) {
    check(Array.isArray(raw.palette) && raw.palette.length > 0 && raw.palette.length <= styleLimits.palette, `a palette has 1 to ${styleLimits.palette} colours`)
    out.palette = raw.palette.map((c) => color(c).toLowerCase())
  }
  if (raw.names !== undefined) out.names = readNames(raw.names)
  return out
}

/** Read a style file. */
export function openStyle(text: string): ChartStyle {
  check(text.length <= styleLimits.text, 'chart style file too large')
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    check(false, 'this file is damaged or is not a chart style')
  }
  return readStyle(value)
}
/** A small JSON file. Looks kept beside the style can go with it, so that the file is complete by itself. */
export function styleFile(style: ChartStyle, names: readonly NamedLook[] = []): { name: string; text: string } {
  const all = mergeNames(style.names, names)
  const full = readStyle({ ...style, ...(all.length ? { names: all } : {}) })
  const slug = full.name.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'chart'
  return { name: slug + '.chart-style.json', text: JSON.stringify(full, null, 2) + '\n' }
}
/** The first list wins where both name one thing. */
export function mergeNames(first: readonly NamedLook[] = [], second: readonly NamedLook[] = []): NamedLook[] {
  const known = new Set(first.map((v) => nameKey(v.name)))
  return [...first, ...second.filter((v) => !known.has(nameKey(v.name)))].slice(0, styleLimits.names)
}

export interface StyleOptions {
  /** Looks by name that hold beside any style. The style's own come first. */
  names?: readonly NamedLook[]
  /** 'names' takes over only the colours of things the style names, and 'none' takes no colour. */
  colors?: 'all' | 'names' | 'none'
  /** Put the style beneath the figure's own settings, for a look that a whole paper shares. Named looks still hold. */
  beneath?: boolean
}

/** A figure in a style. Its data, limits, labels, notes and lines for reference stay as they are. */
export function applyStyle(input: Figure, style: ChartStyle, options: StyleOptions = {}): Figure {
  const figure = readFigure(input), look = readStyle(style)
  const paint = painter(look, options)
  if (figure.kind !== 'grid') {
    const styled = readFigure(finished(paint(figure as PlainFigure), publicationOf(figure as PlainFigure, look, options.beneath)))
    if (!options.beneath) return onPage(styled, look.publication)
    // Only a height that comes from the style may give way.
    return look.publication.heightMm && figure.publication?.heightMm === undefined ? freed(styled) : styled
  }
  // The panels of a grid take what they lack from the grid. What a style sets for their kind alone is set on them.
  const panels = figure.panels.map((panel) => {
    const own: Publication = { ...panel.figure.publication }, target = publicationTarget(panel.figure), typed = look.byType?.[target]
    if (!options.beneath) for (const key of styleKeys) if (key !== 'heightMm' && !(key === 'legend' && own.legend === 'none')) delete own[key]
    const { widthMm: _w, heightMm: _h, ...rest } = typed ? publicationFor(target, typed) : {}
    // The grid's legend would bring back one that the panel hides.
    if (own.legend === undefined && 'legend' in panel.figure.options && panel.figure.options.legend === 'none') own.legend = 'none'
    return { ...panel, figure: finished(paint(panel.figure), { ...reading(panel.figure, rest), ...own }) }
  })
  return readFigure(finished({ ...figure, panels }, publicationOf(figure, look, options.beneath)))
}

/** The settings of a figure that is shown with a style beneath it, less what comes from the style. For saving a figure
 * that was edited as it looks in a paper, so that it keeps following the style. */
export function withoutStyle(input: Figure, style: ChartStyle, options: Omit<StyleOptions, 'beneath'> = {}): Figure {
  const figure = readFigure(input)
  if (figure.kind !== 'grid') return readFigure(less(figure as PlainFigure, applyStyle(stripped(figure as PlainFigure), style, { ...options, beneath: true })))
  const { publication: _p, ...rest } = figure
  const given = applyStyle({ ...rest, panels: figure.panels.map((q) => ({ ...q, figure: stripped(q.figure) })) } as Figure, style, { ...options, beneath: true }) as typeof figure
  return readFigure(less({ ...figure, panels: figure.panels.map((q, i) => ({ ...q, figure: less(q.figure, given.panels[i].figure) })) }, given))
}
/** What a figure sets by itself, beside what a style gives it. */
function less<F extends Figure>(figure: F, given: Figure): F {
  const publication: Publication = { ...figure.publication }
  for (const key of styleTypeKeys) {
    const shared = given.publication?.[key]
    if (shared === undefined) continue
    const own = publicationValue(figure.publication ?? {}, key)
    if (JSON.stringify(own) === JSON.stringify(shared)) delete publication[key]
    // Put back to the usual value, which has to be written down now.
    else if (publication[key] === undefined && own !== null) Object.assign(publication, { [key]: own })
  }
  const out = finished(figure as Figure, publication)
  // A colour that the style gives is not the figure's own.
  if (out.kind === 'xy' || out.kind === 'distribution' || out.kind === 'radar') {
    const theirs = (given as typeof out).series
    out.series = out.series.map((s, i) => {
      if (s.color === undefined || s.color.toLowerCase() !== theirs[i].color) return s
      const { color: _c, ...rest } = s
      return rest
    }) as never
  }
  return out as F
}
function stripped(figure: PlainFigure): PlainFigure {
  const { publication: _p, ...rest } = figure
  if (rest.kind === 'xy' || rest.kind === 'distribution' || rest.kind === 'radar') return { ...rest, series: rest.series.map(({ color: _c, ...s }) => s) } as unknown as PlainFigure
  return rest as PlainFigure
}

/** A style with the look of a figure, to save under a name. */
export function styleFrom(input: Figure, name: string, { colors = true }: { colors?: boolean } = {}): ChartStyle {
  const figure = readFigure(input), p = figure.publication ?? {}
  const publication = Object.fromEntries(styleKeys.flatMap((key) => (p[key] === undefined || (key === 'legend' && p[key] === 'none') ? [] : [[key, p[key]]])))
  const names: NamedLook[] = []
  const add = (look: NamedLook) => {
    if (nameKey(look.name) && !names.some((v) => nameKey(v.name) === nameKey(look.name)) && names.length < styleLimits.names) names.push(look)
  }
  const seen = (f: PlainFigure) => {
    if (f.kind === 'xy') {
      if (f.options.view === 'bar' && f.series.length === 1 && f.series[0].colors) f.series[0].points.forEach(([x], j) => add({ name: f.options.categories?.[x] ?? '', color: f.series[0].colors![j] }))
      else f.series.forEach((s, i) => add({ name: s.name, color: seriesStyle(s, i).color, ...(s.marker ? { marker: s.marker, ...(s.open ? { open: true } : {}) } : {}) }))
    } else if (f.kind === 'distribution') f.series.forEach((s, i) => add({ name: s.name, color: seriesStyle(s, i).color }))
    else if (f.kind === 'panels') for (const s of f.panels.flatMap((q) => q.series)) { if (s.color) add({ name: s.name, color: s.color, ...(s.marker ? { marker: s.marker, ...(s.open ? { open: true } : {}) } : {}) }) }
    else if (f.kind === 'radar') for (const s of f.series) { if (s.color) add({ name: s.name, color: s.color }) }
    else if (f.kind === 'box') {
      groupsOf(f).forEach((g, i) => add({ name: g, color: seriesStyle({ color: f.colors?.[i] }, i).color }))
      for (const b of f.boxes) if (b.group === undefined && b.color) add({ name: b.label, color: b.color })
    }
  }
  if (colors) for (const f of figure.kind === 'grid' ? figure.panels.map((q) => q.figure) : [figure as PlainFigure]) seen(f)
  // A comparison that the author left on free axes says that the look does without.
  const pairs = (figure.kind === 'grid' ? figure.panels.map((q) => ({ ...q.figure, publication: { ...p, ...q.figure.publication } })) : [figure as PlainFigure]).filter(sameQuantity)
  const byType = pairs.length && !pairs.some((f) => f.publication?.aspect?.mode === 'equal') ? {} : { byType: { scatter: crossPlot() } }
  return readStyle({ kind: 'graph-kit-style', version: 1, name, publication, ...byType, ...(names.length ? { names } : {}) })
}

const finished = <F extends Figure>(figure: F, publication: Publication): F => {
  const { publication: _p, ...rest } = figure
  return (Object.keys(publication).length ? { ...rest, publication } : rest) as unknown as F
}
const groupsOf = (f: Extract<PlainFigure, { kind: 'box' }>) => [...new Set(f.boxes.flatMap((b) => (b.group === undefined ? [] : [b.group])))]

/** Words of an axis title that say nothing about the quantity. */
const idle = new Set(['the', 'of', 'and', 'from', 'by', 'at', 'in', 'on', 'mean', 'median', 'total', 'daily', 'hourly', 'monthly', 'log', 'concentration', 'mass'])
/** Whether both axes show one quantity: numbers of the same unit on the same scale, whose titles share a word. Two
 * substances in one unit do not count. */
export function sameQuantity(figure: PlainFigure): boolean {
  if (figure.kind !== 'xy' || figure.options.view === 'bar') return false
  const o = figure.options
  if (o.xScale === 'time' || !o.xLabel || !o.yLabel || (o.xScale === 'log') !== (o.yScale === 'log') || o.stacked || figure.series.some((s) => s.axis)) return false
  const [x, y] = [o.xLabel, o.yLabel].map((t) => unitOf(plainText(t)))
  if (!x.unit || x.unit !== y.unit) return false
  const words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !idle.has(w))
  const [a, b] = [words(x.name), words(y.name)]
  return a.some((w) => b.includes(w))
}
/** Leave out what would change how a figure reads where it does not belong: equal axes and lines on other quantities,
 * and shapes that the figure has already chosen. */
function reading(figure: PlainFigure, typed: Publication): Publication {
  const out = { ...typed }, own = figure.publication ?? {}
  const equal = out.aspect?.mode === 'equal' || out.aspect?.mode === 'units'
  const o = figure.kind === 'xy' ? figure.options : undefined
  // One range for both axes would override limits that differ.
  const tied = !!o && (o.xMin !== o.yMin || o.xMax !== o.yMax)
  if (own.aspect || (equal && (!sameQuantity(figure) || tied))) delete out.aspect
  if (own.referenceLines || !sameQuantity(figure)) delete out.referenceLines
  if (own.orientation) delete out.orientation
  return out
}

function publicationOf(figure: Figure, style: ChartStyle, beneath = false): Publication {
  const own = figure.publication ?? {}, target = publicationTarget(figure)
  const split = figure.kind === 'xy' && !!figure.options.split
  const typed: Publication = { ...(style.byType?.[target] ?? {}) }
  if (split) for (const key of ['widthMm', 'heightMm'] as const) if (style.byType?.grid?.[key] !== undefined) typed[key] = style.byType.grid[key]
  const given = publicationFor(target, { ...style.publication, ...(figure.kind === 'grid' ? typed : reading(figure as PlainFigure, typed)) })
  // A figure without a legend keeps it hidden.
  const hidden = own.legend === 'none' || (own.legend === undefined && 'legend' in figure.options && figure.options.legend === 'none')
  if (hidden) delete given.legend
  // The size of a slide or a poster, which text this large was made for, does not follow into a journal.
  const wall = (own.fontSizePt ?? 0) >= 14
  const widths = style.widthsMm, many = figure.kind === 'grid' || split
  if (beneath) {
    const under: Publication = { ...given, ...own }
    if (own.widthMm !== undefined && own.heightMm === undefined) delete under.heightMm
    if (own.widthMm === undefined && many && widths && !typed.widthMm) under.widthMm = widths[widths.length - 1]
    return fitted(figure, under, given.heightMm !== undefined && under.heightMm === given.heightMm)
  }
  const kept = Object.fromEntries(Object.entries(own).filter(([key]) => !(styleKeys as readonly string[]).includes(key) || (key === 'legend' && hidden))) as Publication
  const out: Publication = { ...given, ...kept }
  if (widths && !typed.widthMm) {
    // A figure of many plots needs the page. Any other keeps the column width it was made for.
    const wide = (wall ? undefined : own.widthMm) ?? (many ? Infinity : 0)
    out.widthMm = widths.find((w) => w >= wide - 1) ?? widths[widths.length - 1]
  }
  if (own.heightMm !== undefined && given.heightMm === undefined && own.widthMm && out.widthMm && target !== 'matrix' && target !== 'radar' && !wall)
    out.heightMm = Math.round(Math.min(600, Math.max(30, (own.heightMm * out.widthMm) / own.widthMm)) * 10) / 10
  return fitted(figure, out, given.heightMm !== undefined)
}

/** The height a figure prints at, or none where it cannot be drawn in that size. */
function drawnHeight(figure: Figure): number {
  try {
    return Number(/ data-height-mm="([\d.]+)"/.exec(renderChartSvg(figure))?.[1])
  } catch {
    return Infinity
  }
}
/** The smallest text on a page that is read from across a room. */
const leastPagePt = 12
/** Draw a figure as large as its page allows. A plot with a shape of its own takes its height from its width, titles and
 * legend, so it starts as wide as the page and is narrowed. Only where that fails does the text get smaller. */
function onPage(figure: Figure, { widthMm: wide, heightMm: high, fontSizePt: text }: Publication): Figure {
  const p = figure.publication
  if (!high || !wide || !p) return figure
  const fits = (f: Figure) => drawnHeight(f) <= high + 0.1
  const shape = p.aspect?.mode === 'panel' ? p.aspect.ratio : 1
  for (let pt = p.fontSizePt ?? text ?? leastPagePt; ; pt = Math.max(leastPagePt, pt - 2)) {
    const at = (widthMm: number) => ({ ...figure, publication: { ...p, widthMm: Math.floor(widthMm * 10) / 10, ...(p.fontSizePt === undefined ? {} : { fontSizePt: pt }) } }) as Figure
    if (p.heightMm) {
      if (fits(at(p.widthMm ?? wide))) return at(p.widthMm ?? wide)
    } else
      for (let i = 0, w = wide; i < 25 && w >= wide * 0.3; i++) {
        const drawn = drawnHeight(at(w))
        if (drawn <= high + 0.1) return at(w)
        w -= Number.isFinite(drawn) ? Math.max(1, (drawn - high) * shape) : wide * 0.05
      }
    if (p.fontSizePt === undefined || pt <= leastPagePt) break
  }
  return freed(figure)
}
/** A figure that a page cannot hold is as high as it needs. */
function freed(figure: Figure): Figure {
  if (figure.publication?.heightMm === undefined || Number.isFinite(drawnHeight(figure))) return figure
  const { heightMm: _h, ...publication } = figure.publication
  return { ...figure, publication } as Figure
}

/** Fit a figure with a shape of its own into the page of a style that sets both a width and a height. */
function fitted(figure: Figure, p: Publication, page: boolean): Publication {
  const high = p.heightMm, wide = p.widthMm
  if (!page || !high || !wide) return p
  const { heightMm: _h, ...free } = p
  const split = figure.kind === 'xy' && figure.options.split ? splitNames(figure).length : 0
  const columns = split && figure.kind === 'xy' ? Math.min(split, figure.options.split!.columns ?? splitColumns(split)) : 1
  const own = p.aspect?.mode === 'equal' || figure.kind === 'matrix' || figure.kind === 'radar' ? 1 : p.aspect?.mode === 'panel' ? p.aspect.ratio : undefined
  const ratio = own && split ? (own * columns) / Math.ceil(split / columns) : own
  if (ratio) return { ...free, widthMm: Math.round(Math.min(wide, Math.max(40, high * ratio)) * 10) / 10 }
  const rows = figure.kind === 'grid' ? Math.max(...gridPlaces(figure.panels, figure.columns).map((q) => q.row)) + 1
    : split ? Math.ceil(split / columns)
    : figure.kind === 'panels' ? figure.panels.length : 1
  // More rows than this do not fit a slide at its type size.
  return rows > 3 ? free : p
}

/** Colours and markers for the series of one figure, and for all the panels of a grid alike. */
function painter(style: ChartStyle, { names = [], colors = 'all', beneath }: StyleOptions) {
  const looks = new Map(mergeNames(style.names, readNames(names)).map((v) => [nameKey(v.name), v]))
  const given = new Map<string, string>()
  const far = (a: string, b: string) => {
    const d = colourDistances(a, b)
    return Math.min(d.usual, ...d.blind.map((v) => v.distance)) >= 12
  }
  return <F extends PlainFigure>(figure: F): F => {
    if (colors === 'none') return figure
    const f: PlainFigure = figure
    /** New colours for a list of names that stand in one legend. */
    const dress = (all: readonly { name: string; color?: string }[], points = (_i: number) => false) => {
      const mine = all.map((s) => looks.get(nameKey(s.name)))
      const fixed = mine.flatMap((v) => (v?.color ? [v.color] : []))
      const free = (style.palette ?? []).filter((c) => fixed.every((o) => far(c, o)))
      const spare = free.length ? free : (style.palette ?? [])
      const here = new Set<string>()
      return all.map((s, i): { color?: string; marker?: MarkerShape; open?: boolean } => {
        const look = mine[i], out: { color?: string; marker?: MarkerShape; open?: boolean } = {}
        if (look?.color) out.color = look.color
        else if (spare.length && colors === 'all' && !(beneath && s.color)) {
          // One name keeps one colour over the panels of a figure.
          const known = given.get(nameKey(s.name))
          out.color = known && !here.has(known) ? known : (spare.find((c) => !here.has(c) && ![...given.values()].includes(c)) ?? spare.find((c) => !here.has(c)) ?? spare[i % spare.length])
          given.set(nameKey(s.name), out.color)
        }
        if (out.color) here.add(out.color)
        if (look?.marker && points(i)) {
          out.marker = look.marker
          out.open = look.open
        }
        return out
      })
    }
    const wear = <S extends object>(s: S, look: object): S => Object.fromEntries(Object.entries({ ...s, ...look }).filter(([, v]) => v !== undefined)) as S
    switch (f.kind) {
      case 'xy': return bars(f, looks) as F ?? (() => {
        const dressed = dress(f.series, (i) => f.series[i].marker !== undefined || (f.options.view === 'scatter' && f.series[i].draw !== 'line'))
        return { ...f, series: f.series.map((s, i) => wear(s, dressed[i])) } as PlainFigure as F
      })()
      case 'distribution': {
        const dressed = dress(f.series)
        return { ...f, series: f.series.map((s, i) => wear(s, dressed[i])) } as PlainFigure as F
      }
      case 'radar': {
        const dressed = dress(f.series)
        return { ...f, series: f.series.map((s, i) => wear(s, dressed[i])) } as PlainFigure as F
      }
      case 'panels': return { ...f, panels: f.panels.map((q) => {
        const dressed = dress(q.series, (i) => !!q.series[i].marker || !!q.series[i].marksOnly)
        return { ...q, series: q.series.map((s, i) => wear(s, dressed[i])) }
      }) } as PlainFigure as F
      case 'box': {
        const groups = groupsOf(f)
        if (!groups.length) return { ...f, boxes: f.boxes.map((b) => wear(b, { color: looks.get(nameKey(b.label))?.color ?? b.color })) } as PlainFigure as F
        const dressed = dress(groups.map((name, i) => ({ name, color: f.colors?.[i] })))
        return { ...f, colors: groups.map((_, i) => dressed[i].color ?? seriesStyle({ color: f.colors?.[i] }, i).color) } as PlainFigure as F
      }
      default: return figure
    }
  }
}
/** Bars of one series take the colours of the categories they stand for. */
function bars(f: XYChart, looks: Map<string, NamedLook>): XYChart | undefined {
  const { categories, view } = f.options, [s] = f.series
  if (view !== 'bar' || f.series.length !== 1 || !categories || looks.get(nameKey(s.name))?.color) return undefined
  const named = s.points.map(([x]) => looks.get(nameKey(categories[x] ?? ''))?.color)
  if (!named.some(Boolean)) return undefined
  const usual = seriesStyle(s, 0).color
  return { ...f, series: [{ ...s, colors: named.map((c, j) => c ?? s.colors?.[j] ?? usual) }] }
}

/** What a publisher says, and where. */
export interface StyleGuide {
  publisher: string
  urls: string[]
  /** The day the pages were read. */
  checked: string
  /** Taken from the pages. */
  rules: string[]
  /** Sensible choices where the pages say nothing. */
  defaults: string[]
}
export interface BuiltInStyle {
  id: string
  style: ChartStyle
  guide: StyleGuide | null
}
const sans = 'Arial, Helvetica, sans-serif'
const okabe = [...safePalettes[0].colors]
/** For two methods that measure one thing. `reading` keeps it off everything else. */
const pair: Publication = crossPlot()
const print: StylePublication = { preset: 'journal', fontFamily: sans, fontSizePt: 8, lineWidthPt: 1, markerSizePt: 3.5, frame: 'box', ticks: 'in', minorTicks: false, grid: 'none', legend: 'auto', showTitle: false }
const made = (name: string, note: string, publication: StylePublication, more: Partial<ChartStyle> = {}): ChartStyle => ({ kind: 'graph-kit-style', version: 1, name, note, publication, palette: okabe, byType: { scatter: pair }, ...more })
/** Ready-made styles. Guidelines change, so check them again before submission. */
export const builtInStyles: readonly BuiltInStyle[] = [
  {
    id: 'copernicus', style: made('AMT and other Copernicus journals', 'One column is 83 mm and two are 120 mm wide.', { ...print, widthMm: 83 }, { widthsMm: [83, 120] }),
    guide: {
      publisher: 'Copernicus Publications (Atmospheric Measurement Techniques)', checked: '2026-12-23',
      urls: ['https://www.atmospheric-measurement-techniques.net/submission.html', 'https://publications.copernicus.org/for_authors/manuscript_preparation.html', 'https://publications.copernicus.org/Copernicus_LaTeX_Package.zip'],
      rules: ['Not narrower than 80 mm', '83 mm for one column and 120 mm for two, from the LaTeX template', 'One sans-serif typeface, such as Arial or Helvetica', 'Colours that readers with colour vision deficiency can tell apart', 'Titles belong in the caption'],
      defaults: ['Text of 8 pt', 'Lines of 1 pt', 'Boxed frame with inward ticks'],
    },
  },
  {
    id: 'acs', style: made('ACS journals', 'One column is up to 84.6 mm and two are up to 177.8 mm wide.', { ...print, widthMm: 84.6 }, { widthsMm: [84.6, 177.8] }),
    guide: {
      publisher: 'American Chemical Society (Environmental Science & Technology)', checked: '2026-12-23',
      urls: ['https://researcher-resources.acs.org/publish/author_guidelines?coden=esthag'],
      rules: ['One column up to 240 pt (84.67 mm), two from 300 to 504 pt (177.8 mm)', 'Text of 4.5 pt or more, and of 8 pt or more in Environmental Science & Technology', 'Lines of 0.5 pt or more', 'Helvetica or Arial', 'No more than 660 pt high with the caption'],
      defaults: ['Data lines of 1 pt', 'Boxed frame with inward ticks', 'Subscripts print at 5.8 pt'],
    },
  },
  {
    id: 'elsevier', style: made('Elsevier journals', 'One column is 90 mm, one and a half are 140 mm and two are 190 mm wide.', { ...print, widthMm: 90, fontSizePt: 8.5 }, { widthsMm: [90, 140, 190] }),
    guide: {
      publisher: 'Elsevier', checked: '2026-12-23',
      urls: ['https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-sizing', 'https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-types', 'https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-faq'],
      rules: ['Widths of 90, 140 and 190 mm', 'Text of 7 pt, and subscripts of 6 pt or more', 'Lines from 0.1 to 1.5 pt, about 1 pt for those that matter', 'Arial, Helvetica, Courier, Times or Symbol'],
      defaults: ['Text of 8.5 pt, which keeps subscripts above 6 pt', 'Boxed frame with inward ticks'],
    },
  },
  {
    id: 'slides', guide: null,
    style: made('Slides, 16:9', 'Fills a widescreen slide of 338.7 by 190.5 mm. A sensible default, not a rule of anyone.', {
      preset: 'journal', widthMm: 338.7, heightMm: 190.5, fontFamily: sans, fontSizePt: 24, lineWidthPt: 3, markerSizePt: 10, frame: 'axes', ticks: 'out', minorTicks: false, grid: 'major', legend: 'right', showTitle: false,
    }),
  },
  {
    id: 'poster', guide: null,
    style: made('Poster', 'For a column 380 mm wide, read from two metres away. A sensible default, not a rule of anyone.', {
      preset: 'journal', widthMm: 380, fontFamily: sans, fontSizePt: 30, lineWidthPt: 4, markerSizePt: 13, frame: 'axes', ticks: 'out', minorTicks: false, grid: 'none', legend: 'top', showTitle: false,
    }),
  },
]

export interface SavedStyle {
  id: string
  style: ChartStyle
}
/** Where a host keeps the reader's own styles. GraphKit checks everything that comes back, so a store may return what it
 * holds as it is. Every method may reject, with a message for the reader. */
export interface StyleStore {
  /** All saved styles, in the order to show them. */
  list(): Promise<readonly { id: string; style: unknown }[]>
  /** Keep a style. Without an id it is new, and the store makes one. With an id it replaces that one. */
  save(style: ChartStyle, id?: string): Promise<string>
  remove(id: string): Promise<void>
  /** Looks by name that hold beside every style, or null. */
  names(): Promise<unknown>
  saveNames(names: readonly NamedLook[]): Promise<void>
  /** Called when another window or paper changes the styles. Returns how to stop. */
  watch?(changed: () => void): () => void
}
/** Everything in a store that can be used, and what is damaged. One damaged style does not hide the others. */
export async function loadStyles(store: StyleStore): Promise<{ styles: SavedStyle[]; names: NamedLook[]; damaged: { id: string; reason: string }[] }> {
  const [list, held] = await Promise.all([store.list(), store.names()])
  const styles: SavedStyle[] = [], damaged: { id: string; reason: string }[] = []
  const reason = (e: unknown) => String((e as Error).message).replace('GraphKit: ', '')
  for (const { id, style } of list) {
    try {
      styles.push({ id, style: readStyle(style) })
    } catch (e) {
      damaged.push({ id, reason: reason(e) })
    }
  }
  let names: NamedLook[] = []
  try {
    names = held == null ? [] : readNames(held)
  } catch (e) {
    damaged.push({ id: 'names', reason: reason(e) })
  }
  return { styles, names, damaged }
}
/** A store in anything that keeps text by key, such as localStorage. For hosts without a database, and for tests. */
export function textStyleStore(storage: Pick<Storage, 'getItem' | 'setItem'>, key = 'graph-kit-styles'): StyleStore {
  type Held = { styles: { id: string; style: unknown }[]; names: unknown }
  const read = (): Held => {
    const text = storage.getItem(key)
    if (!text) return { styles: [], names: null }
    try {
      const { styles, names } = record(JSON.parse(text))
      check(Array.isArray(styles), 'invalid styles')
      return { styles: styles.map(record).map(({ id, style }) => ({ id: String(id), style })), names: names ?? null }
    } catch {
      throw new Error('GraphKit: the saved chart styles are damaged and were left as they are')
    }
  }
  const write = (held: Held) => storage.setItem(key, JSON.stringify(held))
  return {
    list: async () => read().styles,
    async save(style, id = crypto.randomUUID()) {
      const held = read(), at = held.styles.findIndex((s) => s.id === id), entry = { id, style: readStyle(style) }
      if (at < 0) held.styles.push(entry)
      else held.styles[at] = entry
      write(held)
      return id
    },
    async remove(id) {
      const held = read()
      write({ ...held, styles: held.styles.filter((s) => s.id !== id) })
    },
    names: async () => read().names,
    saveNames: async (names) => write({ ...read(), names: readNames(names) }),
  }
}
