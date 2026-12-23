/** Fields for what a line or scatter chart can hold beyond plain series. */
import { useState } from 'react'
import { pasteColorValues } from '../report-data.js'
import { blandAltman, labelSides, palettes, type ChartShade, type ColorScale, type Palette, type PointLabel, type SeriesDraw, type XYChart, type XYSeries } from '../report.js'
import { Check, Choice, Colour, Num, Position, Text } from './fields.js'

const drop = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

export function SeriesLayerFields({ series: s, view, stacked, edit }: { series: XYSeries; view: string; stacked?: boolean; edit: (patch: Partial<XYSeries>) => void }) {
  const labels = s.labels ?? []
  const setLabel = (i: number, patch: Partial<PointLabel>) => edit({ labels: labels.map((l, j) => (i === j ? drop({ ...l, ...patch }) : l)) })
  return (
    <details>
      <summary>Drawing and point labels · {s.name}</summary>
      <div className="gk-row">
        <Choice<SeriesDraw> name="Draw as" value={s.draw} set={(draw) => {
          const now = draw ?? (view === 'scatter' ? 'points' : 'line')
          edit({ draw, ...(now === 'points' ? {} : { fit: undefined, density: undefined, agreement: undefined }), ...(now === 'line' ? { colorValues: undefined } : {}) })
        }}
          choices={[['', stacked ? 'Stacked area' : view === 'scatter' ? 'Points, as the view' : 'Line, as the view'], ['points', 'Points'], ['line', 'Line'], ['both', 'Line and points']]} />
        <Num name="Draw order" value={s.order} set={(order) => edit({ order })} placeholder="0" min={-100} max={100} step={1} title="Higher numbers are drawn on top" />
        <Num name="Line width (pt)" value={s.lineWidthPt} set={(lineWidthPt) => edit({ lineWidthPt })} min={0.25} max={6} step={0.25} />
        <Num name="Marker size (pt)" value={s.markerSizePt} set={(markerSizePt) => edit({ markerSizePt })} min={0.5} max={20} step={0.5} />
        <Num name="Opacity" value={s.opacity} set={(opacity) => edit({ opacity })} placeholder="1" min={0.05} max={1} step={0.05} title="Of the markers and of a stacked area" />
        <Choice<'right'> name="Y axis" value={s.axis} set={(axis) => edit({ axis })} choices={[['', 'Left'], ['right', 'Right']]} />
        {(s.draw ?? (view === 'scatter' ? 'points' : '')) === 'points' && !s.axis && <Check name="Bias and limits of agreement" value={!!s.agreement} set={(on) => edit({ agreement: on ? {} : undefined })} title="For differences: their mean, and 1.96 standard deviations either way" />}
        {s.agreement && <Check name="With confidence intervals" value={s.agreement.ci !== false} set={(on) => edit({ agreement: drop({ ...s.agreement, ci: on ? undefined : false }) })} />}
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

type Scale = 'log' | 'time'
/** Linear, log and date scales, and the right-hand axis. A change of scale drops the settings the new one cannot have. */
export function ScaleFields({ chart, change }: { chart: XYChart; change: (chart: XYChart) => void }) {
  const o = chart.options
  if (o.categories) return null
  const bars = o.view === 'bar'
  const set = (axis: 'x' | 'y' | 'y2', scale?: Scale) => {
    const options = { ...o, [`${axis}Scale`]: scale, ...(axis === 'y2' ? {} : { [`${axis}Step`]: undefined }) }
    for (const end of [`${axis}Min`, `${axis}Max`] as const) if (scale === 'time' || (scale && (options[end as 'xMin'] ?? 1) <= 0)) options[end as 'xMin'] = undefined
    if (options.xScale !== 'log' && !options.yScale && !options.y2Scale) options.nonPositive = undefined
    let { series } = chart
    // The numbers of a fit stay the same until its space is chosen.
    if (scale === 'log') series = series.map((s) => (s.fit && !s.fit.space ? { ...s, fit: { ...s.fit, space: 'linear' as const } } : s))
    if (scale === 'time') {
      const years = series.every((s) => s.points.every(([x]) => Number.isInteger(x) && x >= 1500 && x <= 2500))
      series = series.map(({ fit: _f, xErrors: _x, ...s }) => ({ ...s, points: years ? s.points.map(([x, y]) => [Date.UTC(x, 0), y]) : s.points }))
      options.xTicks = undefined
      options.annotations = options.annotations?.filter((a) => a.axis === 'y')
      options.shades = options.shades?.filter((a) => a.axis === 'y')
    }
    const { publication: old, ...rest } = chart
    const publication = scale === 'time' && old ? drop({ ...old, referenceLines: undefined, aspect: old.aspect?.mode === 'panel' ? old.aspect : undefined }) : old
    change({ ...rest, series, options: drop(options), ...(publication ? { publication } : {}) })
  }
  const right = chart.series.some((s) => s.axis), log = o.xScale === 'log' || !!o.yScale || !!o.y2Scale
  const patch = (p: Partial<XYChart['options']>) => change({ ...chart, options: drop({ ...o, ...p }) })
  return (
    <>
      <div className="gk-row">
        <Choice<Scale> name="X scale" value={o.xScale} set={(v) => set('x', v)} choices={[['', 'Linear'], ...(bars ? [] : [['log', 'Log']] as const), ['time', 'Dates (UTC)']]} />
        {!bars && !(o.stacked && o.view === 'line') && <Choice<'log'> name="Y scale" value={o.yScale} set={(v) => set('y', v)} choices={[['', 'Linear'], ['log', 'Log']]} />}
        {log && <Check name="Leave out values at or below zero, and print how many" value={!!o.nonPositive} set={(v) => patch({ nonPositive: v ? 'omit' : undefined })} />}
      </div>
      {right && (
        <div className="gk-row">
          <Text name="Right axis title" value={o.y2Label} set={(y2Label) => patch({ y2Label })} />
          <Num name="Right minimum" value={o.y2Min} set={(y2Min) => patch({ y2Min })} />
          <Num name="Right maximum" value={o.y2Max} set={(y2Max) => patch({ y2Max })} />
          <Choice<'log'> name="Right scale" value={o.y2Scale} set={(v) => set('y2', v)} choices={[['', 'Linear'], ['log', 'Log']]} />
        </div>
      )}
    </>
  )
}

export function ShadeFields({ options: o, start, change }: { options: XYChart['options']; /** The first X, where a range on a date axis begins. */ start: number; change: (patch: Partial<XYChart['options']>) => void }) {
  const shades = o.shades ?? []
  const set = (i: number, patch: Partial<ChartShade>) => change({ shades: shades.map((v, j) => (i === j ? drop({ ...v, ...patch }) : v)) })
  return (
    <>
      {shades.map((v, i) => (
        <div className="gk-row" key={i}>
          <Choice<'x' | 'y'> name="Shaded axis" value={v.axis} set={(axis) => set(i, { axis, ...(o.xScale === 'time' ? { from: start, to: undefined } : {}) })} choices={[['x', 'X'], ['y', 'Y']]} />
          <Position name="From" time={v.axis === 'x' && o.xScale === 'time'} value={v.from} set={(from) => set(i, { from })} placeholder="Edge" />
          <Position name="To" time={v.axis === 'x' && o.xScale === 'time'} value={v.to} set={(to) => set(i, { to })} placeholder="Edge" />
          <Text name="Name in the legend" value={v.label} set={(label) => set(i, { label })} />
          <Colour name="Shade colour" value={v.color} usual="#9aa0a6" set={(color) => set(i, { color })} />
          <Num name="Opacity" value={v.opacity} set={(opacity) => set(i, { opacity })} placeholder="0.25" min={0.05} max={1} step={0.05} />
          <button type="button" onClick={() => change({ shades: shades.length > 1 ? shades.filter((_, j) => j !== i) : undefined })}>
            Remove range
          </button>
        </div>
      ))}
      <div className="gk-row" style={{ marginTop: '.5rem' }}>
        <button type="button" disabled={shades.length >= 16} onClick={() => {
          const axis = o.categories || o.xScale === 'time' ? 'y' : 'x'
          const log = axis === 'y' ? o.yScale : o.xScale
          change({ shades: [...shades, { axis, from: log ? 1 : 0, to: log ? 2 : 1 }] })
        }}>
          Shade a range
        </button>
      </div>
    </>
  )
}

/** Turn one method against another into a plot of their differences. */
export function AgreementFields({ chart, change }: { chart: XYChart; change: (chart: XYChart) => void }) {
  const [error, setError] = useState('')
  const o = chart.options
  if (o.view !== 'scatter' || o.xScale || o.yScale || !chart.series.length || chart.series.some((s) => s.agreement || s.axis)) return null
  const make = (difference: 'absolute' | 'percent') => () => {
    try {
      change(blandAltman(chart, difference))
      setError('')
    } catch (err) {
      setError(String(err))
    }
  }
  return (
    <details>
      <summary>Bland–Altman plot</summary>
      <p>Replaces the two methods with the differences Y − X against their means, with the bias and the limits that hold about 95 % of the differences. Reset chart brings the pairs back.</p>
      <div className="gk-row">
        <button type="button" onClick={make('absolute')}>Differences</button>
        <button type="button" onClick={make('percent')}>Differences in percent</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
