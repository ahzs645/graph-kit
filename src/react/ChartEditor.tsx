import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { hasExampleData } from '../examples.js'
import { printPages, type FigurePage, type WritePdf } from '../print.js'
import type { StyleStore } from '../chart-style.js'
import type { CheckOptions } from '../report-check.js'
import type { PdfFonts } from '../report-export.js'
import { panelGrid, plainText, readFigure, renderChartSvg, svgDataUrl, type Figure } from '../report.js'
import { ChartPicker } from './ChartPicker.js'
import { ExportFields } from './editor/ExportFields.js'
import { useKeptFocus } from './editor/focus.js'
import { useHistory } from './editor/history.js'
import { figureParts } from './editor/parts.js'
import { Settings, useSettings } from './editor/Settings.js'
import { StyleFields, useStyles } from './editor/StyleFields.js'
import { Button, Row, Surface } from './editor/surface.js'
import { reason } from './editor/types.js'
import { ProblemContext } from './fields.js'
import { CheckList, useFigureCheck } from './FigureCheck.js'
import type { NamedChart } from './GridFields.js'

export { ChartSeriesFields } from './editor/ChartSeriesFields.js'
export { ChartStyleFields } from './editor/ChartStyleFields.js'
export { ChartTable } from './editor/ChartTable.js'
export { OpenChart } from './editor/DataFields.js'
export { AnalysisFields, FigureFields } from './editor/FigureFields.js'
export { StyleFields, useStyles } from './editor/StyleFields.js'
export { PublicationFields } from './editor/PublicationFields.js'
export type { NamedChart } from './GridFields.js'

interface Drawing { spec: Figure; svg: string }
/** The drawing of a figure, or why there is none. */
function draw(chart: Figure, render: (chart: Figure) => string): Drawing | { error: string; empty?: number } {
  const empty = chart.kind === 'grid' ? chart.panels.findIndex(({ figure: f }) => f.kind === 'xy' && !f.series.length) : -1
  if (empty >= 0) return { empty, error: `Panel ${empty + 1} has no measurements yet. Paste them under Data, or remove the panel.` }
  try {
    const spec = readFigure(chart)
    return { spec, svg: render(spec) }
  } catch (err) {
    return { error: reason(err) }
  }
}
/** A number is wrong for a moment while it is typed, so an error waits until the typing rests. */
function useSettled(error: string | undefined) {
  const [settled, settle] = useState(error)
  useEffect(() => {
    const timer = setTimeout(() => settle(error), error ? 500 : 0)
    return () => clearTimeout(timer)
  }, [error])
  return error && settled ? error : undefined
}

/** The drawing with its settings beside it, or below it where there is little room. The host owns the frame around it and
 * what is saved. Files, pictures and host insertions all use the preview's artwork. */
export function ChartEditor({
  initial,
  render = renderChartSvg,
  fileName = 'figure',
  palette,
  onApply,
  applyLabel = 'Apply chart',
  writePdf,
  pdfFonts,
  checkOptions,
  pngDpi = 600,
  charts,
  pages = printPages,
  toolbar,
  styleStore,
}: {
  initial: Figure
  /** Keeps the reader's own styles and their colours by name. Without one the ready-made styles and style files remain.
   * Give the same object each time. */
  styleStore?: StyleStore
  /** Host controls under the preview. They get the figure as edited so far. A change is previewed, checked and
   * undone by Reset chart, as one made with the built-in fields. */
  toolbar?: (figure: Figure, change: (next: Figure) => void) => ReactNode
  /** Writes the PDF in place of GraphKit, for a host with its own pages. */
  writePdf?: WritePdf
  /** TrueType fonts to embed in the PDF. Without them it names Helvetica, Times or Courier. */
  pdfFonts?: PdfFonts | (() => Promise<PdfFonts>)
  /** The journal's limits for the figure check. */
  checkOptions?: CheckOptions
  /** The resolution a PNG starts with. */
  pngDpi?: number
  /** Other charts of the document, which can become panels of a grid. */
  charts?: readonly NamedChart[]
  pages?: (figure: Figure) => FigurePage[]
  render?: (chart: Figure) => string
  palette?: readonly string[]
  fileName?: string
  onApply?: (chart: Figure, svg: string) => Promise<void> | void
  applyLabel?: string
}) {
  const { value: chart, set, undo, redo, canUndo, canRedo } = useHistory(initial)
  const settings = useSettings(initial)
  const styles = useStyles(styleStore)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [said, say] = useState('')
  const [dpi, setDpi] = useState(pngDpi)
  const start = chart.kind === 'xy' && !chart.series.length

  const plot = useMemo(() => (start ? undefined : draw(chart, render)), [chart, render, start])
  const now = plot && 'svg' in plot ? plot : undefined
  // The last drawing stays in view while a setting is wrong.
  const last = useRef<Drawing | undefined>(now)
  useEffect(() => { last.current = now ?? (start ? undefined : last.current) }, [now, start])
  const seen = now ?? (start ? undefined : last.current)
  const fault = plot && 'error' in plot ? plot : undefined
  const settled = useSettled(fault?.error)
  // The message stands next to the control that was changed last while all was well.
  const [culprit, blame] = useState('')
  const problem = useMemo(() => (fault ? { id: culprit, message: settled, pending: !settled } : null), [fault, culprit, settled])
  const drawn = !!now
  const change = useCallback((next: Figure) => {
    if (drawn) blame(document.activeElement?.id ?? '')
    say('')
    setError('')
    set(next)
  }, [drawn, set])
  const step = (move: () => void, message = '') => {
    move()
    setError('')
    say(message)
  }

  const view = useRef<HTMLDivElement>(null), keep = useKeptFocus(view, chart)
  async function run(action: () => Promise<void> | void) {
    const from = document.activeElement
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(reason(err))
    } finally {
      setBusy(false)
      // A disabled button loses the keyboard. Give it back.
      setTimeout(() => { if (document.activeElement === document.body && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true }) })
    }
  }

  const check = useFigureCheck(seen?.spec, checkOptions)
  const size = seen && /^<svg[^>]* data-width-mm="([\d.]+)" data-height-mm="([\d.]+)"/.exec(seen.svg)
  const toData = (scope = 'whole') => settings.go({ scope, part: 'data', setting: 'paste' })
  const choose = (figure: Figure) => {
    change(figure)
    settings.go({ scope: 'whole', part: figure.kind === 'grid' ? 'panels' : 'data' })
  }

  return (
    <Surface root>
      <fieldset disabled={busy}>
        <ProblemContext.Provider value={problem}>
          <div className={start ? 'gk-frame gk-start' : 'gk-frame'}>
            <div className="gk-view" ref={view} onFocus={keep}>
              {start && <ChartPicker choose={choose} widthsMm={checkOptions?.widthsMm} />}
              {seen && (
                <figure className="gk-picture">
                  <img alt={plainText(('description' in seen.spec.options && seen.spec.options.description) || seen.spec.options.title || 'Chart preview')} src={svgDataUrl(seen.svg)} />
                </figure>
              )}
              {seen && (
                <div className="gk-facts">
                  {size && <span>Prints at {size[1]} × {size[2]} mm</span>}
                  <button type="button" className="gk-found" data-level={check.problems ? 'problem' : undefined} onClick={() => settings.go({ scope: settings.scope, part: 'check' })}>
                    Figure check: {check.error ? 'not possible' : check.count || 'nothing found'}
                  </button>
                </div>
              )}
              <div role="status" hidden={!settled && !said}>
                {settled ? (
                  <div className="gk-notice gk-section">
                    <p>{seen && !('empty' in fault!) ? 'The last change cannot be drawn, so this is the chart from before it. ' : ''}{settled}</p>
                    {fault!.empty !== undefined && <Row><Button action={() => toData('panel' + fault!.empty)}>Go to the data of panel {fault!.empty + 1}</Button></Row>}
                  </div>
                ) : said && <p className="gk-notice">{said}</p>}
              </div>
              {now && hasExampleData(now.spec) && (
                <div className="gk-notice gk-section">
                  <p>This chart shows made-up data. Paste your own under Data{now.spec.kind === 'grid' ? ' of each panel' : ''}.</p>
                </div>
              )}
              {toolbar && <div className="gk-host">{toolbar(chart, change)}</div>}
              {(!start || canUndo || canRedo) && <div className="gk-row">
                {onApply && !start && <Button kind="main" disabled={!now} action={() => now && run(() => onApply(now.spec, now.svg))}>{applyLabel}</Button>}
                <Button disabled={!canUndo} action={() => step(undo)}>Undo</Button>
                <Button disabled={!canRedo} action={() => step(redo)}>Redo</Button>
                <Button kind="danger apart" disabled={chart === initial} help="Back to the chart as you opened it" action={() => step(() => set(initial), 'The chart is as it was when you opened it. Undo brings your changes back.')}>Reset chart</Button>
              </div>}
              {error && <p role="alert">{error}</p>}
            </div>
            <div className="gk-settings">
              {start ? <div className="gk-stack">{figureParts({ figure: chart, change: choose, palette })[0].content}</div> : (
                <Settings state={settings} figure={chart} change={change} palette={palette} charts={charts} readings={seen?.spec} looks={<StyleFields figure={chart} change={change} styles={styles} say={say} />}
                  wrap={chart.kind === 'grid' ? undefined : () => {
                    change(panelGrid([chart], { columns: 2, ...(chart.publication?.preset ? {} : { publication: { preset: 'journal' } }) }))
                    settings.go({ scope: 'whole', part: 'panels' })
                  }}
                  extra={[
                    { id: 'check', name: 'Check', content: seen && <CheckList figure={seen.spec} check={check} go={settings.go} />, ...(check.found.length ? { count: { shown: String(check.found.length), means: check.count } } : {}) },
                    { id: 'export', name: 'Export', content: <ExportFields figure={now?.spec} svg={now?.svg} printed={!!size} {...{ fileName, run, dpi, setDpi, pngDpi, pages, writePdf, pdfFonts }} /> },
                  ]} />
              )}
            </div>
          </div>
        </ProblemContext.Provider>
      </fieldset>
    </Surface>
  )
}
