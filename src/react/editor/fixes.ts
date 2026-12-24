/** The setting that answers each finding of the figure check. */
import { nextLabel } from '../../print-layout.js'
import { plainText, type Figure, type Finding, type PlainFigure } from '../../report.js'
import type { Jump } from './surface.js'

export interface Fix { jump: Jump; name: string }

/** The place of a panel in a grid, from the name the check gives it. */
function panelOf(figure: Figure, name?: string) {
  if (figure.kind !== 'grid' || !name) return -1
  const first = figure.publication?.panelLabel
  const labels = figure.panels.map((p, i) => (p.figure.publication?.panelLabel ?? (first ? nextLabel(first, i) : '')) || 'panel ' + (i + 1))
  return labels.indexOf(name)
}
const named = (message: string, names: readonly string[]) => Math.max(0, names.findIndex((n) => n && message.includes(`“${plainText(n)}”`)))

export function fixOf(finding: Finding, whole: Figure): Fix | undefined {
  const { rule, message } = finding
  const page = (setting: string, name: string, part = 'style'): Fix => ({ jump: { scope: 'whole', part, setting }, name })
  // The size of the page and of its text belong to the whole figure.
  if (rule === 'text-size') return page('fontSizePt', 'Text size')
  if (rule === 'text-squeezed' || rule === 'overlap' || rule === 'cut' || rule === 'size') return page('widthMm', 'Printed width')

  const at = panelOf(whole, finding.panel)
  if (whole.kind === 'grid' && at < 0) {
    if (rule === 'line-width') return page('lineWidthPt', 'Line width')
    const empty = rule === 'example' ? 'Panels' : undefined
    return empty ? { jump: { scope: 'whole', part: 'panels' }, name: empty } : undefined
  }
  const figure = (whole.kind === 'grid' ? whole.panels[at].figure : whole) as PlainFigure
  const scope = whole.kind === 'grid' ? 'panel' + at : 'whole'
  const to = (part: string, setting: string, name: string, list?: { list: string; item: number }): Fix => ({ jump: { scope, part, setting, ...list }, name })
  const xy = figure.kind === 'xy' ? figure : undefined
  const one = xy && { list: 'series', item: named(message, xy.series.map((s) => s.name)) }

  switch (rule) {
    case 'example': return xy || figure.kind === 'box' ? to('data', 'paste', 'Data') : { jump: { scope, part: 'data' }, name: 'Data' }
    case 'line-width': return to('style', 'lineWidthPt', 'Line width')
    case 'unequal-axes': return to('style', 'aspect', 'Shape')
    case 'legend': return to('labels', 'legend', 'Legend')
    case 'colour-blind': case 'grey': case 'faint': return one && to('series', 'seriesColour', 'Series colour', one)
    case 'crowded': return one && to('series', 'colourBy', 'Density and colour', one)
    case 'split': return { jump: { scope, part: 'data', setting: 'split' }, name: 'Split into panels' }
    case 'whiskers': return to('boxes', 'whiskers', 'Whiskers')
    case 'error-bars': return xy && to('axes', 'yMin', 'Axis limits')
    case 'outside': return xy ? to('axes', 'yMin', 'Axis limits') : figure.kind === 'box' ? to('axes', 'valueMin', 'Axis limits') : undefined
    case 'axis-title': case 'unit': {
      if (xy) {
        if (/^The colour axis/.test(message)) return to('series', 'scaleTitle', 'Scale title')
        const right = /^The right Y axis/.test(message), across = !right && /^The X axis/.test(message) !== !!xy.options.horizontal
        return right ? to('axes', 'y2Label', 'Right axis title') : across ? to('axes', 'xLabel', 'X axis title') : to('axes', 'yLabel', 'Y axis title')
      }
      if (figure.kind === 'panels') return /^The X axis/.test(message) ? to('axes', 'xLabel', 'Horizontal axis') : to('panels', 'panelUnit', 'Panel units', { list: 'panels', item: Math.max(0, figure.panels.findIndex((p) => !p.unit)) })
      return figure.kind === 'distribution' || figure.kind === 'radar' ? undefined : to(figure.kind === 'matrix' ? 'labels' : 'axes', 'unit', 'Units')
    }
    default: return undefined
  }
}
