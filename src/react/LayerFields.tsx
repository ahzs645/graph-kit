/** Fields for what a line or scatter chart can hold beyond plain series. */
import { labelSides, type ChartShade, type PointLabel, type SeriesDraw, type XYChart, type XYSeries } from '../report.js'
import { Check, Choice, Colour, Num, Text } from './fields.js'

const drop = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

export function SeriesLayerFields({ series: s, view, edit }: { series: XYSeries; view: string; edit: (patch: Partial<XYSeries>) => void }) {
  const labels = s.labels ?? []
  const setLabel = (i: number, patch: Partial<PointLabel>) => edit({ labels: labels.map((l, j) => (i === j ? drop({ ...l, ...patch }) : l)) })
  return (
    <details>
      <summary>Drawing and point labels · {s.name}</summary>
      <div className="gk-row">
        <Choice<SeriesDraw> name="Draw as" value={s.draw} set={(draw) => edit({ draw, ...(draw && draw !== 'points' ? { fit: undefined } : {}) })}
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
      <button type="button" disabled={shades.length >= 16} onClick={() => change({ shades: [...shades, { axis: o.categories ? 'y' : 'x', from: 0, to: 1 }] })}>
        Shade a range
      </button>
    </>
  )
}
