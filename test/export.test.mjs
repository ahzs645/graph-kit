import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { crc32 as zlibCrc, deflateSync, inflateSync } from 'node:zlib'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { snapshots } from '../scripts/snapshot-specs.mjs'
import { ChartEditor } from '../dist/react/ChartEditor.js'
import { crc32, pngWithDpi, printedSize, sizedSvg, svgToPdf } from '../dist/report-export.js'
import { renderChartSvg } from '../dist/report.js'

const figure = {
  kind: 'xy', version: 1, publication: { preset: 'journal', widthMm: 90, heightMm: 60 },
  series: [{ name: 'Sites τ', points: [[1, -2], [4, 5]], color: '#0072b2', opacity: 0.5 }],
  options: { view: 'scatter', width: 900, height: 600, legend: 'right', xLabel: 'Depth (m)', yLabel: '*{BC} (µg m^{-3})', title: 'A (b) “c”' },
}
const wrap = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${inside}</svg>`
/** Objects of a PDF, found through its cross-reference table, so that a wrong offset fails. */
function open(pdf) {
  const text = Buffer.from(pdf).toString('latin1')
  const table = Number(/startxref\n(\d+)\n%%EOF/.exec(text)[1])
  assert.ok(text.startsWith('xref', table))
  const places = [...text.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
  const objects = places.map((at, i) => {
    assert.ok(text.startsWith(`${i + 1} 0 obj\n`, at), 'object ' + (i + 1))
    const body = text.slice(at, text.indexOf('\nendobj', at)), stream = body.indexOf('stream\n')
    if (stream < 0) return { head: body }
    const from = at + stream + 7, length = Number(/\/Length (\d+)/.exec(body)[1])
    assert.ok(text.startsWith('\nendstream', from + length))
    return { head: body.slice(0, stream), data: inflateSync(pdf.subarray(from, from + length)) }
  })
  return { objects, pages: objects.filter((o) => o.head.includes('/Type /Page ')), contents: objects.filter((o) => o.data && !o.head.includes('Length1') && !o.data.includes('beginbfchar')).map((o) => o.data.toString('latin1')) }
}

test('a PDF page has the printed size and the parts of the figure', async () => {
  const pdf = await svgToPdf(renderChartSvg(figure))
  const { objects, pages, contents } = open(pdf)
  const [, w, h] = /MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pages[0].head).map(Number)
  assert.ok(Math.abs(w - (90 * 72) / 25.4) < 0.01 && Math.abs(h - (60.09 * 72) / 25.4) < 0.02, `${w} ${h}`)
  const names = objects.map((o) => /BaseFont \/(\S+)/.exec(o.head)?.[1]).filter(Boolean)
  assert.deepEqual(names.sort(), ['Helvetica', 'Helvetica-Oblique'])
  assert.ok(objects.some((o) => o.head.includes('/ca 0.5 /CA 1')))
  // A minus sign is copied as one.
  assert.match(contents[0], /ActualText <feff2212>/)
  assert.equal((contents[0].match(/^q$/gm) ?? []).length, (contents[0].match(/^Q$/gm) ?? []).length)
  assert.ok(objects.at(-1).head.includes(Buffer.from('A (b) “c”', 'utf16le').swap16().toString('hex')))
  // The same chart gives the same file.
  assert.deepEqual(await svgToPdf(renderChartSvg(figure)), pdf)
})

test('coordinates, transforms and curves', async () => {
  const draw = async (inside) => open(await svgToPdf(wrap(inside))).contents[0].split('\n').slice(2).join('\n')
  assert.equal(await draw('<rect x="1" y="2" width="50%" height="4" fill="#ff0000"/>'), '1 0 0 rg\n1 2 50 4 re\nf')
  assert.match(await draw('<path d="M1 2h3v-1l-1 -1Q10 10 20 0Z" fill="none" stroke="#000000"/>'), /1 2 m\n4 2 l\n4 1 l\n3 0 l\n7\.667 6\.667 13\.333 6\.667 20 0 c\nh\nS$/)
  assert.match(await draw('<g transform="translate(10 20) rotate(-90) scale(0.5 1)"><rect x="0" y="0" width="1" height="1" fill="#000"/></g>'), /^q\n0 -0\.5 1 0 10 20 cm\n0 0 0 rg\n0 0 1 1 re\nf\nQ$/)
  assert.match(await draw('<line x1="0" y1="0" x2="5" y2="5" stroke="#000000" stroke-width="2" stroke-dasharray="3 1"/>'), /2 w\n0 J\n0 j\n\[3 1\] 0 d\n0 0 m\n5 5 l\nS$/)
  // Hello is 722 + 556 + 222 + 222 + 556 thousandths wide in Helvetica.
  assert.match(await draw('<text x="50" y="10" font-size="10" text-anchor="end" fill="#000000">Hello</text>'), /1 0 0 -1 27\.22 10 Tm <48656c6c6f> Tj/)
  assert.match(await draw('<text x="0" y="0" font-size="10">m<tspan dy="-3.6" font-size="7.2">2</tspan></text>'), /<6d> Tj\n\/F1 7\.2 Tf\n1 0 0 -1 8\.33 -3\.6 Tm <32> Tj/)
})

test('what the writer does not know is an error, not a gap', async () => {
  await assert.rejects(svgToPdf(wrap('<image href="x"/>')), /cannot draw the SVG element image/)
  await assert.rejects(svgToPdf(wrap('<rect width="1" height="1" filter="url(#a)"/>')), /attribute filter of rect/)
  await assert.rejects(svgToPdf(wrap('<path d="M0 0A1 1 0 0 1 2 2"/>')), /path command A/)
  await assert.rejects(svgToPdf(wrap('<rect width="1" height="1" fill="url(#a)"/>')), /colour url/)
  await assert.rejects(svgToPdf(wrap('<text x="1" y="1">漢</text>')), /standard PDF fonts have no “漢”/)
  await assert.rejects(svgToPdf(wrap('<g>').replace('</svg>', '')), /cut short/)
  await assert.rejects(svgToPdf([]), /1 to 500/)
  await assert.rejects(svgToPdf(wrap(''), { fonts: { regular: new Uint8Array(50) } }), /TrueType/)
})

test('every kind of chart becomes a page', async () => {
  const svgs = []
  for (const [, spec] of snapshots()) {
    // A few of these specs show what the renderer refuses.
    try { svgs.push(renderChartSvg(spec)) } catch {}
  }
  assert.ok(svgs.length > 60)
  assert.equal(open(await svgToPdf(svgs)).pages.length, svgs.length)
})

const file = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
test('an embedded font has the glyphs in use and nothing else', { skip: !existsSync(file) && 'no TrueType font on this machine' }, async () => {
  const regular = new Uint8Array(readFileSync(file))
  const { objects } = open(await svgToPdf(renderChartSvg(figure), { fonts: { regular } }))
  assert.ok(objects.some((o) => /BaseFont \/[A-Z]{6}\+LiberationSans \/Encoding \/Identity-H/.test(o.head)))
  assert.ok(!objects.some((o) => o.head.includes('/Type1')))
  const cut = objects.find((o) => o.head.includes('Length1')).data
  assert.ok(cut.length < regular.length / 5, `${cut.length} of ${regular.length}`)
  assert.ok(objects.find((o) => o.data?.includes('beginbfchar')).data.includes('<2212>'))
  await assert.rejects(svgToPdf(wrap('<text x="1" y="1">漢</text>'), { fonts: { regular } }), /PDF font has no “漢”/)
})

test('an SVG file has its size in millimetres, and a screen chart keeps pixels', () => {
  const svg = renderChartSvg(figure)
  // Heights are whole pixels, so 60 mm becomes 60.09.
  assert.deepEqual(printedSize(svg), { widthMm: 90, heightMm: 60.09 })
  assert.match(sizedSvg(svg), /^<svg [^>]*width="90mm" height="60\.09mm" viewBox=/)
  assert.equal(sizedSvg(svg).replace(/^<svg[^>]*>/, ''), svg.replace(/^<svg[^>]*>/, ''))
  const screen = renderChartSvg({ ...figure, publication: undefined, series: [{ name: 'A', points: [[1, 2], [3, 4]] }] })
  assert.equal(sizedSvg(screen), screen)
})

test('a PNG says its resolution once', () => {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(zlibCrc ? zlibCrc(body) : crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0])
  const png = new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.from([0, 0]))), chunk('IEND', Buffer.alloc(0))]))
  const once = Buffer.from(pngWithDpi(png, 600)), at = once.indexOf('pHYs')
  // 600 dots per inch are 23,622 per metre.
  assert.deepEqual([once.readUInt32BE(at + 4), once.readUInt32BE(at + 8), once[at + 12]], [23622, 23622, 1])
  assert.equal(once.length, png.length + 21)
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926)
  const twice = Buffer.from(pngWithDpi(once, 300))
  assert.equal(twice.length, once.length)
  assert.equal(twice.readUInt32BE(twice.indexOf('pHYs') + 4), 11811)
  assert.throws(() => pngWithDpi(new Uint8Array(60), 300), /expected a PNG/)
  assert.throws(() => pngWithDpi(png, 0), /resolution/)
})

test('the editor offers a PDF without a host, and a resolution for printed figures', () => {
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: figure, onApply() {} }))
  for (const text of ['>PDF<', 'PNG resolution', '1000 dpi']) assert.ok(html.includes(text), text)
})
