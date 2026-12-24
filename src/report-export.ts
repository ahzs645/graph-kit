/** Files that keep the printed size of a chart. */
import { check, number } from './report-core.js'
export { svgToPdf, type PdfFonts, type PdfOptions } from './report-pdf.js'

/** The size a chart prints at, in millimetres, or nothing for a chart made for a screen. */
export function printedSize(svg: string): { widthMm: number; heightMm: number } | undefined {
  const [, w, h] = /^<svg[^>]* data-width-mm="([\d.]+)" data-height-mm="([\d.]+)"/.exec(svg) ?? []
  return Number(w) > 0 && Number(h) > 0 ? { widthMm: Number(w), heightMm: Number(h) } : undefined
}

/** Give the SVG file of a printed chart its size in millimetres, so that Word, Inkscape or Illustrator open it at
 * that size. Hosts that read the size of a chart in pixels should keep the renderer's own SVG. */
export function sizedSvg(svg: string): string {
  const size = printedSize(svg)
  if (!size) return svg
  return svg.replace(/^<svg[^>]*>/, (tag) => tag.replace(/ width="[^"]*"/, ` width="${size.widthMm}mm"`).replace(/ height="[^"]*"/, ` height="${size.heightMm}mm"`))
}

const signature = [137, 80, 78, 71, 13, 10, 26, 10]
let codes: Uint32Array | undefined
export function crc32(bytes: Uint8Array): number {
  codes ??= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
    return n
  })
  let c = 0xffffffff
  for (const b of bytes) c = codes[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Store the resolution in a PNG, in place of any it has. The pixels do not change. */
export function pngWithDpi(png: Uint8Array, dpi: number): Uint8Array {
  check(png.length > 45 && signature.every((b, i) => png[i] === b), 'expected a PNG file')
  check(number(dpi) && dpi >= 1 && dpi <= 10000, 'a resolution is from 1 to 10,000 dots per inch')
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const chunk = new Uint8Array(21), own = new DataView(chunk.buffer)
  own.setUint32(0, 9)
  chunk.set([112, 72, 89, 115], 4) // pHYs
  const metre = Math.round(dpi / 0.0254)
  own.setUint32(8, metre)
  own.setUint32(12, metre)
  chunk[16] = 1
  own.setUint32(17, crc32(chunk.subarray(4, 17)))
  const parts: Uint8Array[] = [png.subarray(0, 8)]
  for (let at = 8; at + 12 <= png.length; ) {
    const end = at + 12 + view.getUint32(at), name = String.fromCharCode(...png.subarray(at + 4, at + 8))
    check(end <= png.length, 'the PNG file is cut short')
    if (name !== 'pHYs') parts.push(png.subarray(at, end))
    if (name === 'IHDR') parts.push(chunk)
    at = end
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
