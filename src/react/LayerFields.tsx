/** Fields for what a line or scatter chart can hold beyond plain series. */
import { useState } from 'react'
import { pasteColorValues } from '../report-data.js'
import { labelSides, palettes, type ChartShade, type ColorScale, type Palette, type PointLabel, type SeriesDraw, type XYChart, type XYSeries } from '../report.js'
import { Check, Choice, Colour, Num, Text } from './fields.js'

const drop = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

export function SeriesLayerFields({ series: s, view, edit }: { series: XYSeries; view: string; edit: (patch: Partial<XYSeries>) => void }) {
  const labels = s.labels ?? []
  const setLabel = (i: number, patch: Partial<PointLabel>) => edit({ labels: labels.map((l, j) => (i === j ? drop({ ...l, ...patch }) : l)) })
  return (
    <details>
      <summary>Drawing and point labels · {s.name}</summary>
      <div className="gk-row">
        <Choice<SeriesDraw> name="Draw as" value={s.draw} set={(draw) => {
          const now = draw ?? (view === 'scatter' ? 'points' : 'line')
          edit({ draw, ...(now === 'points' ? {} : { fit: undefined, density: undefined }), ...(now === 'line' ? { colorValues: undefined } : {}) })
        }}
          choices={[['', view === 'scatter' ? 'Points, as the view' : 'Line, as the view'], ['points', 'Points'], ['line', 'Line'], ['both', 'Line and points']]} />
        <Num name="Draw order" value={s.order} set={(order) => edit({ order })} placeholder="0" min={-100} max={100} step={1} title="Higher numbers are drawn on top" />
        <Num name="Line width (pt)" value={s.lineWidthPt} set={(lineWidthPt) => edit({ lineWidthPt })} min={0.25} max={6} step={0.25} />
        <Num name="Marker size (pt)" value={s.markerSizePt} set={(markerSizePt) => edit({ markerSizePt })} min={0.5} max={20} step={0.5} />
        {s.yErrors && <Check name="Y errors as a band" value={s.band} set={(band) => edit({ band })} />}
      </div>
      {labels.map((l, i) => (
        <div className="gk-row" key={i}>
          <Num name={`Point, 1 to ${s.points.length}`} value={l.point + 1} min={1} max={s.points.length} step={1} set={(n) => setLabel(i, { point: Math.max(0, Math.min(s.points.length - 1, Math.round(n ?? 1) - 1)) })} />
          <Text name="Point label" value={l.text} set={(text) => setLabel(i, { text: text ?? '' })} />
          <Choice name="Side" value={l.side} set={(side) => setLabel(i, { side })} choices={[['', 'Where there is room'], ...labelSides.map((v) => [v, v[0].toUpperCase() + v.slice(1)] as const)]} />
          <button type="button" onClick={() => edit({ labels: labels.length > 1 ? labels.filter((_, j) => j !== i) : undefined })}>
            Remove label
          </button>
        </div>
      ))}
      <button type="button" disabled={labels.length >= 100} onClick={() => edit({ labels: [...labels, { point: Math.min(labels.length, s.points.length - 1), text: '' }] })}>
        Label a point
      </button>
    </details>
  )
}

const paletteNames: Record<Palette, string> = { viridis: 'Viridis', cividis: 'Cividis', greys: 'Greys', blues: 'Blues', rdbu: 'Red to blue, two-sided' }

/** Cells or a third variable for the series drawn as points, and the one scale of colours they share. */
export function ColourFields({ chart, change }: { chart: XYChart; change: (chart: XYChart) => void }) {
  const [text, setText] = useState('')
  const [target, choose] = useState(-1)
  const [error, setError] = useState('')
  const o = chart.options, c = o.colorScale ?? {}
  const free = chart.series.flatMap((s, i) => ((s.draw ?? (o.view === 'scatter' ? 'points' : o.view)) === 'line' || o.view === 'bar' ? [] : [{ s, i }]))
  if (!free.length) return null
  const cells = chart.series.some((s) => s.density), values = chart.series.some((s) => s.colorValues)
  // The ends and the title of a scale of counts mean nothing for another variable.
  const fresh = () => (c.palette || c.reverse || c.bar === false ? drop({ palette: c.palette, reverse: c.reverse, bar: c.bar }) : undefined)
  const edit = (i: number, patch: Partial<XYSeries>) => change({ ...chart, options: drop({ ...o, colorScale: !!patch.density === cells ? o.colorScale : fresh() }), series: chart.series.map((s, j) => (i === j ? drop({ ...s, ...patch }) : s)) })
  const set = (patch: Partial<ColorScale>) => {
    const next = drop({ ...c, ...patch })
    change({ ...chart, options: drop({ ...o, colorScale: Object.keys(next).length ? next : undefined }) })
  }
  return (
    <details>
      <summary>Density and colour by value</summary>
      {free.map(({ s, i }) => (
        <div className="gk-row" key={i}>
          <Choice<'hex' | 'square' | 'values'> name={`Colour of ${s.name}`} value={s.density ? s.density.shape ?? 'hex' : s.colorValues || target === i ? 'values' : ''}
            set={(v) => {
              setError('')
              choose(v === 'values' ? i : -1)
              if (v !== 'values') edit(i, v ? { density: { ...s.density, shape: v }, colorValues: undefined, xErrors: undefined, yErrors: undefined, band: undefined } : { density: undefined, colorValues: undefined })
            }}
            choices={[['', 'One colour'], ...(values || s.draw === 'both' ? [] : [['hex', 'Number of points in hexagons'], ['square', 'Number of points in squares']] as const), ...(cells ? [] : [['values', 'A third variable']] as const)]} />
          {s.density && <Num name="Cells across the plot" value={s.density.across} placeholder="40" min={10} max={150} step={1} set={(across) => edit(i, { density: drop({ ...s.density, across }) })} />}
          {s.colorValues && target !== i && <button type="button" onClick={() => choose(i)}>Replace the values</button>}
        </div>
      ))}
      {target >= 0 && chart.series[target] && (
        <>
          <label>
            Values for {chart.series[target].name}, one line for each of its {chart.series[target].points.length} points. A blank line has no value.
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="button" disabled={!text.trim()} onClick={() => {
            try {
              change(pasteColorValues(chart, text, target))
              setText('')
              setError('')
              choose(-1)
            } catch (err) {
              setError(String(err))
            }
          }}>
            Apply values
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      )}
      {(cells || values) && (
        <div className="gk-row">
          <Text name="Scale title" value={c.label} set={(label) => set({ label })} placeholder={cells ? 'Count' : 'Name (unit)'} />
          <Choice<Palette> name="Palette" value={c.palette} set={(palette) => set({ palette, ...(palette === 'rdbu' ? {} : { center: undefined }) })} choices={[['', 'Viridis'], ...palettes.filter((v) => v !== 'viridis').map((v) => [v, paletteNames[v]] as const)]} />
          <Choice<'log'> name="Colour steps" value={c.scale} set={(scale) => set({ scale, ...(scale ? Object.fromEntries((['min', 'max', 'center'] as const).filter((k) => (c[k] ?? 1) <= 0).map((k) => [k, undefined])) : {}) })} choices={[['', 'Even'], ['log', 'Log']]} />
          <Num name="Scale from" value={c.min} set={(min) => set({ min })} />
          <Num name="Scale to" value={c.max} set={(max) => set({ max })} />
          {c.palette === 'rdbu' && <Num name="Middle" value={c.center} set={(center) => set({ center })} />}
          <Check name="Reverse" value={c.reverse} set={(reverse) => set({ reverse })} />
          <Check name="Hide the colour bar" value={c.bar === false} set={(v) => set({ bar: v ? false : undefined })} />
        </div>
      )}
    </details>
  )
}

/** Linear and log scales. A chart that gains a log axis drops the settings such an axis cannot have. */
export function ScaleFields({ chart, change }: { chart: XYChart; change: (chart: XYChart) => void }) {
  const o = chart.options
  if (o.view === 'bar') return null
  const set = (axis: 'x' | 'y', log: boolean) => {
    const options = { ...o, [`${axis}Scale`]: log ? 'log' : undefined, [`${axis}Step`]: undefined }
    for (const end of [`${axis}Min`, `${axis}Max`] as const) if (log && (options[end as 'xMin'] ?? 1) <= 0) options[end as 'xMin'] = undefined
    if (!options.xScale && !options.yScale) options.nonPositive = undefined
    // The numbers of a fit stay the same until its space is chosen.
    const series = log ? chart.series.map((s) => (s.fit && !s.fit.space ? { ...s, fit: { ...s.fit, space: 'linear' as const } } : s)) : chart.series
    change({ ...chart, series, options: drop(options) })
  }
  return (
    <div className="gk-row">
      {(['x', 'y'] as const).map((axis) => (
        <Choice key={axis} name={`${axis.toUpperCase()} scale`} value={o[`${axis}Scale`] === 'log' ? 'log' : ''} set={(v) => set(axis, v === 'log')} choices={[['', 'Linear'], ['log', 'Log']]} />
      ))}
      {(o.xScale || o.yScale) && (
        <Check name="Leave out values at or below zero, and print how many" value={!!o.nonPositive} set={(v) => change({ ...chart, options: drop({ ...o, nonPositive: v ? 'omit' as const : undefined }) })} />
      )}
    </div>
  )
}

export function ShadeFields({ options: o, change }: { options: XYChart['options']; change: (patch: Partial<XYChart['options']>) => void }) {
  const shades = o.shades ?? []
  const set = (i: number, patch: Partial<ChartShade>) => change({ shades: shades.map((v, j) => (i === j ? drop({ ...v, ...patch }) : v)) })
  return (
    <>
      {shades.map((v, i) => (
        <div className="gk-row" key={i}>
          <Choice<'x' | 'y'> name="Shaded axis" value={v.axis} set={(axis) => set(i, { axis })} choices={[['x', 'X'], ['y', 'Y']]} />
          <Num name="From" value={v.from} set={(from) => set(i, { from })} placeholder="Edge" />
          <Num name="To" value={v.to} set={(to) => set(i, { to })} placeholder="Edge" />
          <Text name="Name in the legend" value={v.label} set={(label) => set(i, { label })} />
          <Colour name="Shade colour" value={v.color} usual="#9aa0a6" set={(color) => set(i, { color })} />
          <Num name="Opacity" value={v.opacity} set={(opacity) => set(i, { opacity })} placeholder="0.25" min={0.05} max={1} step={0.05} />
          <button type="button" onClick={() => change({ shades: shades.length > 1 ? shades.filter((_, j) => j !== i) : undefined })}>
            Remove range
          </button>
        </div>
      ))}
      <div className="gk-row" style={{ marginTop: '.5rem' }}>
        <button type="button" disabled={shades.length >= 16} onClick={() => change({ shades: [...shades, { axis: o.categories ? 'y' : 'x', from: (o.categories ? o.yScale : o.xScale) ? 1 : 0, to: (o.categories ? o.yScale : o.xScale) ? 2 : 1 }] })}>
          Shade a range
        </button>
      </div>
    </>
  )
}
