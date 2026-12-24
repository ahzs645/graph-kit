import { publicationFields, publicationFor, type XYChart, type XYSeries } from '../../report.js'
import { takesHatch } from '../../report-xy.js'

export type Editable = { chart: XYChart; onChange: (chart: XYChart) => void }
export type Options = XYChart['options']

/** The object without its undefined entries. */
export const drop = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
export const capital = (text: string) => text.replace(/^./, (c) => c.toUpperCase())
/** 'inside-top-left' as 'Top left'. */
export const cornerName = (corner: string) => capital(corner.replace('inside-', '').replace('-', ' '))

/** Hatching goes with the area it fills. */
export const unhatched = (series: XYSeries[], options: Options) => series.map((s) => { if (!s.hatch || takesHatch(s, options)) return s; const { hatch: _, ...rest } = s; return rest })
/** Change options of a chart, and leave out what the new view has no use for. */
export function changeOptions({ chart, onChange }: Editable, patch: Partial<Options>) {
  const options = drop({ ...chart.options, ...patch })
  // A setting such as equal axes does not survive a change to bars.
  const publication = chart.publication && publicationFor(options.view, chart.publication)
  if (options.view === 'bar' && options.showN && !chart.series.some((s) => s.counts)) delete options.showN
  const series = unhatched(options.view === 'scatter' || options.view === chart.options.view ? chart.series
    : chart.series.map((s) => {
      const { fit, density, colorValues, agreement, ...rest } = s
      if (options.view === 'line') return s.draw === 'points' ? s : s.draw === 'both' && colorValues ? { ...rest, colorValues } : rest
      // Bars keep nothing that belongs to points and lines.
      const { draw: _d, order: _o, lineWidthPt: _w, markerSizePt: _m, labels: _l, band: _b, axis: _a, opacity: _p, ...bar } = rest
      return bar
    }), options)
  onChange({ ...chart, series, options, ...(publication ? { publication } : {}) })
}

/** A place on an axis in a few characters. */
export const place = (value: number, time?: boolean) => (time && Math.abs(value) <= 8.6e15 ? new Date(value).toISOString().slice(0, 10) : String(Number(value.toPrecision(6))))
/** An error as a sentence for the author. */
export const reason = (error: unknown) => capital(String(error instanceof Error ? error.message : error).replace(/^GraphKit: /, '')
  // Settings go by their names in the editor.
  .replace(/invalid publication (\w+)/i, (all, key) => { const field = publicationFields.find((f) => f.key === key); return field ? field.label + ' is not valid' : all }))
