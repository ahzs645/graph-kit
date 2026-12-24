/** The files a figure can be saved as. */
import type { ReactNode } from 'react'
import { rasterizeSvg } from '../../report-browser.js'
import { sizedSvg, svgToPdf, type PdfFonts } from '../../report-export.js'
import type { FigurePage, WritePdf } from '../../print.js'
import { analysisCsv, chartCsv, type Figure } from '../../report.js'
import { Choice } from '../fields.js'
import { Button, Section } from './surface.js'

export function download(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function ExportFields({ figure, svg, printed, fileName, run, dpi, setDpi, pngDpi, pages, writePdf, pdfFonts }: {
  /** Absent while the chart cannot be drawn. */
  figure?: Figure
  svg?: string
  /** The figure has a size in millimetres. */
  printed: boolean
  fileName: string
  run: (action: () => Promise<void> | void) => void
  dpi: number
  setDpi: (dpi: number) => void
  pngDpi: number
  pages: (figure: Figure) => FigurePage[]
  writePdf?: WritePdf
  pdfFonts?: PdfFonts | (() => Promise<PdfFonts>)
}) {
  const file = (name: string, help: string, make: (figure: Figure, svg: string) => Promise<Blob> | Blob, end: string, more?: ReactNode) => (
    <li>
      <Button disabled={!figure || !svg} action={() => figure && svg && run(async () => download(fileName + end, await make(figure, svg)))}>{name}</Button>
      <p className="gk-note">{help}</p>
      {more && <div className="gk-wide">{more}</div>}
    </li>
  )
  const sizes = [...new Set([300, 600, 1000, pngDpi])].sort((a, b) => a - b).map((v) => [String(v), v + ' dpi'] as const)
  return (
    <Section name="Download the figure" note={figure && svg ? undefined : 'The chart cannot be drawn as it is now. Mend it or take the last change back first.'}>
      <ul className="gk-files">
        {file('PDF', `Lines and text at the ${printed ? 'printed size' : 'size on screen'}, for a journal.${!writePdf && !pdfFonts ? ' It uses a standard font without embedding it, which some journals refuse.' : ''}`, async (figure) => (
          writePdf ? await writePdf(pages(figure))
            : new Blob([(await svgToPdf(pages(figure).map((p) => p.svg), { fonts: typeof pdfFonts === 'function' ? await pdfFonts() : pdfFonts })) as BlobPart], { type: 'application/pdf' })
        ), '.pdf')}
        {file('SVG', 'Lines and text for a drawing program or a web page.', (_, svg) => new Blob([sizedSvg(svg)], { type: 'image/svg+xml' }), '.svg')}
        {file('PNG', 'A picture made of dots, for slides or a word processor.', async (_, svg) => new Blob([new Uint8Array(await rasterizeSvg(svg, printed ? { dpi } : undefined))], { type: 'image/png' }), '.png',
          printed && <Choice name="PNG resolution" value={String(dpi)} set={(v) => setDpi(Number(v))} choices={sizes} />)}
        {file('CSV', 'The readings as a table for a spreadsheet.', (figure) => new Blob(['\ufeff' + (figure.kind === 'xy' || figure.kind === 'distribution' ? chartCsv(figure) : analysisCsv(figure))], { type: 'text/csv;charset=utf-8' }), '.csv')}
        {file('Chart JSON', 'The chart with its data and settings, to open and edit again.', (figure) => new Blob([JSON.stringify({ renderer: 'graph-kit', source: figure }, null, 2)], { type: 'application/json' }), '.graph-kit.json')}
      </ul>
    </Section>
  )
}
