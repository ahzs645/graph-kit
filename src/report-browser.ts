/** Browser-only raster output. Pass rasterizeSvg directly to Document Kit's registry.
 * Use SVG produced by the chart renderer, never raw markup from a saved report. */
import { renderChartSvg, svgDataUrl } from './report.js'

async function draw(svg: string, pixelWidth?: number): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined') throw new Error('A browser canvas is required to rasterize a chart')
  const img = new Image()
  img.src = svgDataUrl(svg)
  await img.decode()
  const width = img.naturalWidth, height = img.naturalHeight
  if (!(width && height)) throw new Error('Expected nonempty chart artwork')
  // A figure drawn for print is sampled at 600 dots per inch of its printed width.
  const printed = Number(/^<svg[^>]* data-width-mm="([\d.]+)"/.exec(svg)?.[1])
  const target = pixelWidth ?? (printed
    ? Math.floor(Math.min((printed / 25.4) * 600, 8192, Math.sqrt((31_900_000 * width) / height), (8192 * width) / height))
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

export async function rasterizeSvg(svg: string, pixelWidth?: number): Promise<Uint8Array> {
  const canvas = await draw(svg, pixelWidth)
  const image = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode chart')), 'image/png')
  })
  return new Uint8Array(await image.arrayBuffer())
}

export async function chartPngDataUrl(input: unknown, pixelWidth?: number): Promise<string> {
  const canvas = await draw(renderChartSvg(input), pixelWidth)
  const url = canvas.toDataURL('image/png')
  if (!url.startsWith('data:image/png;base64,')) throw new Error('Could not encode chart')
  return url
}
