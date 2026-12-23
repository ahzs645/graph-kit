import { analysisPages } from './analysis-svg.js'
import { isAnalysisKind } from './analysis.js'
import { isPublication } from './publication.js'
import { publicationArtwork } from './publication-svg.js'
import { readFigure, renderChartSvg, type Figure, type ReportFont } from './report.js'

export interface FigurePage {
  svg: string
  width: number
  height: number
  /** The width a figure has settings for. It prints at this size when the paper is large enough. */
  widthMm?: number
}
export type WritePdf = (pages: readonly FigurePage[]) => Promise<Blob>

/** Only pass renderer output here. The dimensions can grow with the legend. */
export function artwork(svg: string): FigurePage {
  const [, width, height] = svg.match(/<svg[^>]+width="(\d+)" height="(\d+)"/) ?? []
  if (!(Number(width) > 0 && Number(height) > 0)) throw Error('Missing chart size.')
  return { svg, width: Number(width), height: Number(height) }
}

export function printPages(source: Figure, font?: ReportFont): FigurePage[] {
  if (isPublication(source.publication)) {
    const { svg, width, height, widthMm } = publicationArtwork(readFigure(source), font)
    return [{ svg, width, height, widthMm }]
  }
  if (isAnalysisKind(source.kind))
    return analysisPages(source, font).map(({ svg, width, height }) => ({ svg, width, height }))
  return [artwork(renderChartSvg(source, font))]
}

/** Fit a printable chart on letter paper. A host with a PDF writer supplies
 * the document and SVG engine. Neither is needed when viewing a chart. */
export async function vectorPdf<T>(
  pages: readonly FigurePage[],
  create: (landscape: boolean) => T,
  append: (doc: T, landscape: boolean) => void,
  draw: (doc: T, svg: string, box: { x: number; y: number; width: number; height: number }) => Promise<void>,
  save: (doc: T) => Blob,
) {
  if (!pages.length) throw Error('No chart to print.')
  const doc = create(pages[0].width > pages[0].height)
  for (const [i, page] of pages.entries()) {
    const landscape = page.width > page.height
    if (i) append(doc, landscape)
    const w = landscape ? 792 : 612,
      h = landscape ? 612 : 792
    const printed = page.widthMm === undefined ? Infinity : (page.widthMm * 72) / 25.4 / page.width
    const k = Math.min((w - 56) / page.width, (h - 56) / page.height, printed)
    const width = page.width * k,
      height = page.height * k
    await draw(doc, page.svg, { x: (w - width) / 2, y: (h - height) / 2, width, height })
  }
  return save(doc)
}
