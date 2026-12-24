/** Browser-only raster output. Pass rasterizeSvg directly to Document Kit's registry.
 * Use SVG produced by the chart renderer, never raw markup from a saved report. */
import { pngWithDpi, printedSize } from './report-export.js'
import { renderChartSvg, svgDataUrl } from './report.js'

/** A width in pixels, or a resolution for a chart with a printed width. */
export type PngSize = number | { dpi: number }

async function draw(svg: string, size?: PngSize): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined') throw new Error('A browser canvas is required to rasterize a chart')
  const img = new Image()
  img.src = svgDataUrl(svg)
  await img.decode()
  const width = img.naturalWidth, height = img.naturalHeight
  if (!(width && height)) throw new Error('Expected nonempty chart artwork')
  // A figure drawn for print is sampled at 600 dots per inch of its printed width.
  const printed = printedSize(svg)?.widthMm
  const most = Math.floor(Math.min(8192, Math.sqrt((31_900_000 * width) / height), (8192 * width) / height))
  const inches = (printed ?? 0) / 25.4
  if (typeof size === 'object') {
    if (!printed) throw new Error('A resolution needs a chart with a printed width. Choose the journal style or set a width.')
    if (!(size.dpi >= 1)) throw new Error('A resolution is 1 dpi or more.')
    if (Math.round(inches * size.dpi) > most) throw new Error(`This chart is too large for ${size.dpi} dpi. It can have up to ${Math.floor(most / inches)} dpi. Use the PDF or SVG for more detail.`)
  }
  const target = typeof size === 'object' ? Math.round(inches * size.dpi) : size ?? (printed
    ? Math.floor(Math.min(inches * 600, most))
    : Math.min(width * 3, Math.max(width, 1200)))
  const rows = Math.round(height * (target / width))
  if (!Number.isInteger(target) || target < 1 || target > 8192 || rows < 1 || rows > 8192 || target * rows > 32_000_000)
    throw new Error('Invalid chart raster size')
  const canvas = document.createElement('canvas')
  canvas.width = target
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Chart canvas unavailable')
  ctx.drawImage(img, 0, 0, target, rows)
  return canvas
}

/** A PNG with its resolution inside, so that Word places a printed chart at its true size. */
export async function rasterizeSvg(svg: string, size?: PngSize): Promise<Uint8Array> {
  const canvas = await draw(svg, size)
  const image = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode chart')), 'image/png')
  })
  const png = new Uint8Array(await image.arrayBuffer())
  const printed = printedSize(svg)
  return printed ? pngWithDpi(png, canvas.width / (printed.widthMm / 25.4)) : png
}

export async function chartPngDataUrl(input: unknown, size?: PngSize): Promise<string> {
  const png = await rasterizeSvg(renderChartSvg(input), size)
  let text = ''
  for (let i = 0; i < png.length; i += 0x8000) text += String.fromCharCode(...png.subarray(i, i + 0x8000))
  return 'data:image/png;base64,' + btoa(text)
}
