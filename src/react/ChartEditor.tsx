import { useMemo, useState, type ReactNode } from 'react'
import { hasExampleData } from '../examples.js'
import { printPages, type FigurePage, type WritePdf } from '../print.js'
import { rasterizeSvg } from '../report-browser.js'
import type { CheckOptions } from '../report-check.js'
import { sizedSvg, svgToPdf, type PdfFonts } from '../report-export.js'
import {
  analysisCsv, chartCsv, panelGrid, plainText, readFigure, renderChartSvg, svgDataUrl, type Figure,
} from '../report.js'
import { ChartPicker } from './ChartPicker.js'
import { ChartTable } from './editor/ChartTable.js'
import { FigureFields } from './editor/FigureFields.js'
import { Button, Surface } from './editor/surface.js'
import { Choice } from './fields.js'
import { FigureCheck } from './FigureCheck.js'
import type { NamedChart } from './GridFields.js'

export { ChartSeriesFields } from './editor/ChartSeriesFields.js'
export { ChartStyleFields } from './editor/ChartStyleFields.js'
export { ChartTable } from './editor/ChartTable.js'
export { OpenChart } from './editor/DataFields.js'
export { AnalysisFields, FigureFields } from './editor/FigureFields.js'
export { PublicationFields } from './editor/PublicationFields.js'

function download(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Host owns the modal and persistence. SVG, PNG and host insertions all use the preview's artwork. */
export type { NamedChart } from './GridFields.js'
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
}: {
  initial: Figure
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
  const [chart, setChart] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dpi, setDpi] = useState(pngDpi)
  const plot = useMemo(() => {
    if (chart.kind === 'xy' && !chart.series.length) return { error: 'Paste measurements or open a chart file.' }
    const empty = chart.kind === 'grid' ? chart.panels.findIndex(({ figure: f }) => f.kind === 'xy' && !f.series.length) : -1
    if (empty >= 0) return { error: `Panel ${empty + 1} has no measurements yet. Paste them under Data and chart files, or remove the panel.` }
    try {
      const spec = readFigure(chart)
      return { spec, svg: render(spec) }
    } catch (err) {
      return { error: String(err) }
    }
  }, [chart, render])
  async function run(fn: () => Promise<void> | void) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }
  const { spec, svg } = plot
  const printed = svg && /^<svg[^>]* data-width-mm="([\d.]+)" data-height-mm="([\d.]+)"/.exec(svg)

  return (
    <Surface>
      <fieldset disabled={busy} style={{ minWidth: 0, border: 0, padding: 0, margin: 0 }}>
        {svg && (
          <img
            alt={
              plainText(('description' in chart.options && chart.options.description) || chart.options.title || 'Chart preview')
            }
            src={svgDataUrl(svg)}
          />
        )}
        {printed && (
          <p>
            Prints at {printed[1]} × {printed[2]} mm
            {!writePdf && !pdfFonts && '. The PDF uses a standard font without embedding it, which some journals refuse.'}
          </p>
        )}
        {chart.kind === 'xy' && !chart.series.length ? <ChartPicker choose={setChart} widthsMm={checkOptions?.widthsMm} /> : plot.error && <p role="status">{plot.error}</p>}
        {spec && hasExampleData(spec) && <p role="status">This chart shows made-up data. Paste your own under Data and chart files.</p>}
        {toolbar?.(chart, setChart)}
        <div className="gk-row">
          {spec && svg && (
            <>
              <Button
                action={() =>
                  run(async () =>
                    download(
                      fileName + '.pdf',
                      writePdf
                        ? await writePdf(pages(spec))
                        : new Blob([(await svgToPdf(pages(spec).map((p) => p.svg), { fonts: typeof pdfFonts === 'function' ? await pdfFonts() : pdfFonts })) as BlobPart], { type: 'application/pdf' }),
                    ),
                  )
                }
              >
                PDF
              </Button>
              {onApply && <Button action={() => run(() => onApply(spec, svg))}>{applyLabel}</Button>}
              <Button
                action={() =>
                  download(
                    fileName + '.graph-kit.json',
                    new Blob([JSON.stringify({ renderer: 'graph-kit', source: spec }, null, 2)], {
                      type: 'application/json',
                    }),
                  )
                }
              >
                Chart JSON
              </Button>
              <Button action={() => download(fileName + '.svg', new Blob([sizedSvg(svg)], { type: 'image/svg+xml' }))}>
                SVG
              </Button>
              <Button
                action={() =>
                  run(async () =>
                    download(
                      fileName + '.png',
                      new Blob([new Uint8Array(await rasterizeSvg(svg, printed ? { dpi } : undefined))], { type: 'image/png' }),
                    ),
                  )
                }
              >
                PNG
              </Button>
              <Button
                action={() =>
                  download(
                    fileName + '.csv',
                    new Blob(
                      [
                        '\ufeff' +
                          (spec.kind === 'xy' || spec.kind === 'distribution' ? chartCsv(spec) : analysisCsv(spec)),
                      ],
                      { type: 'text/csv;charset=utf-8' },
                    ),
                  )
                }
              >
                CSV
              </Button>
            </>
          )}
          <Button
            action={() => {
              setChart(initial)
              setError('')
            }}
          >
            Reset chart
          </Button>
        </div>
        {printed && (
          <div className="gk-row">
            <Choice name="PNG resolution" value={String(dpi)} set={(v) => setDpi(Number(v))} choices={[...new Set([300, 600, 1000, pngDpi])].sort((a, b) => a - b).map((v) => [String(v), v + ' dpi'] as const)} />
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {spec && <FigureCheck figure={spec} options={checkOptions} />}
        {chart.source && <p>Source · {chart.source}</p>}
        <FigureFields figure={chart} change={setChart} palette={palette} charts={charts} open={initial.kind === 'xy' && !initial.series.length} />
        {chart.kind !== 'grid' && (chart.kind !== 'xy' || !!chart.series.length) && (
          <div className="gk-row">
            <Button action={() => setChart(panelGrid([chart], { columns: 2, ...(chart.publication?.preset ? {} : { publication: { preset: 'journal' } }) }))}>
              Put in a panel grid
            </Button>
          </div>
        )}
        {spec && <ChartTable chart={spec} />}
      </fieldset>
    </Surface>
  )
}
