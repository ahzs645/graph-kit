/** Fields for what a line or scatter chart can hold beyond plain series. */
import { useState } from 'react'
import { pasteColorValues } from '../report-data.js'
import { blandAltman, labelSides, palettes, plainText, twoSided, type ChartShade, type ColorScale, type Palette, type PointLabel, type SeriesDraw, type XYChart, type XYSeries } from '../report.js'
import { Button, Fields, Items, Row, Section } from './editor/surface.js'
import { capital, drop, place, reason } from './editor/types.js'
import { Area, Check, Choice, Colour, HatchField, Num, Position, Text } from './fields.js'

type SeriesEdit = { series: XYSeries; view: string; stacked?: boolean; edit: (patch: Partial<XYSeries>) => void }
type ChartEdit = { chart: XYChart; change: (chart: XYChart) => void }

/** Points, a line or both. */
export function DrawAs({ series: s, view, stacked, edit }: SeriesEdit) {
  return (
    <Choice<SeriesDraw> name="Draw as" value={s.draw} set={(draw) => {
      const now = draw ?? (view === 'scatter' ? 'points' : 'line')
      edit({ draw, ...(now === 'points' ? {} : { fit: undefined, density: undefined, agreement: undefined }), ...(now === 'line' ? { colorValues: undefined } : {}) })
    }}
      choices={[['', stacked ? 'Stacked area' : view === 'scatter' ? 'Points, as the view' : 'Line, as the view'], ['points', 'Points'], ['line', 'Line'], ['both', 'Line and points']]} />
  )
}
export function SeriesSizes({ series: s, edit }: SeriesEdit) {
  return (
    <>
      <Num name="Line width (pt)" value={s.lineWidthPt} set={(lineWidthPt) => edit({ lineWidthPt })} min={0.25} max={6} step={0.25} />
      <Num name="Marker size (pt)" value={s.markerSizePt} set={(markerSizePt) => edit({ markerSizePt })} min={0.5} max={20} step={0.5} />
    </>
  )
}
export function SeriesPlace({ series: s, view, edit }: SeriesEdit) {
  return (
    <Section name="Axis, order and error bars">
      <Fields>
        <Choice<'right'> name="Y axis" value={s.axis} set={(axis) => edit({ axis })} choices={[['', 'Left'], ['right', 'Right']]} />
        <Num name="Draw order" value={s.order} set={(order) => edit({ order })} placeholder="0" min={-100} max={100} step={1} title="Higher numbers are drawn on top" />
        <Num name="Opacity" setting="opacity" value={s.opacity} set={(opacity) => edit({ opacity })} placeholder="1" min={0.05} max={1} step={0.05} title="Of the markers and of a stacked area" />
        {(s.draw ?? (view === 'scatter' ? 'points' : '')) === 'points' && !s.axis && <Check name="Bias and limits of agreement" value={!!s.agreement} set={(on) => edit({ agreement: on ? {} : undefined })} title="For differences: their mean, and 1.96 standard deviations either way" />}
        {s.agreement && <Check name="With confidence intervals" value={s.agreement.ci !== false} set={(on) => edit({ agreement: drop({ ...s.agreement, ci: on ? undefined : false }) })} />}
        {s.yErrors && <Check name="Y errors as a band" value={s.band} set={(band) => edit({ band })} />}
      </Fields>
    </Section>
  )
}
export function PointLabels({ series: s, edit }: Pick<SeriesEdit, 'series' | 'edit'>) {
  const labels = s.labels ?? []
  const setLabel = (i: number, patch: Partial<PointLabel>) => edit({ labels: labels.map((l, j) => (i === j ? drop({ ...l, ...patch }) : l)) })
  return (
    <Section name="Point labels">
      <Items name={`Point labels of ${plainText(s.name)}`} items={labels.map((l) => ({ name: plainText(l.text) || 'No text', state: 'Point ' + (l.point + 1) }))}
        add={(choose) => (
          <Row>
            <Button disabled={labels.length >= 100} action={() => { edit({ labels: [...labels, { point: Math.min(labels.length, s.points.length - 1), text: '' }] }); choose(labels.length) }}>Label a point</Button>
          </Row>
        )}>
        {(i) => (
          <>
            <Fields key={i}>
              <Num name={`Point, 1 to ${s.points.length}`} value={labels[i].point + 1} min={1} max={s.points.length} step={1} set={(n) => setLabel(i, { point: Math.max(0, Math.min(s.points.length - 1, Math.round(n ?? 1) - 1)) })} />
              <Text name="Point label" value={labels[i].text} set={(text) => setLabel(i, { text: text ?? '' })} />
              <Choice name="Side" value={labels[i].side} set={(side) => setLabel(i, { side })} choices={[['', 'Where there is room'], ...labelSides.map((v) => [v, capital(v)] as const)]} />
            </Fields>
            <Row>
              <Button kind="danger apart" action={() => edit({ labels: labels.length > 1 ? labels.filter((_, j) => j !== i) : undefined })}>Remove label</Button>
            </Row>
          </>
        )}
      </Items>
    </Section>
  )
}
/** All layers of one series. */
export function SeriesLayerFields(own: SeriesEdit) {
  return (
    <>
      <Fields>
        <DrawAs {...own} />
        <SeriesSizes {...own} />
      </Fields>
      <SeriesPlace {...own} />
      <PointLabels {...own} />
    </>
  )
}

const paletteNames: Record<Palette, string> = { viridis: 'Viridis', cividis: 'Cividis', greys: 'Greys', blues: 'Blues', rdbu: 'Red to blue, two-sided', puor: 'Purple to orange, two-sided', brbg: 'Brown to green, two-sided' }
/** Whether a series can take cells or a third variable. */
export const takesColours = (s: XYSeries, view: string) => view !== 'bar' && (s.draw ?? (view === 'scatter' ? 'points' : view)) !== 'line'
const counted = (chart: XYChart) => chart.series.some((s) => s.density)
const measured = (chart: XYChart) => chart.series.some((s) => s.colorValues)

/** Cells or a third variable for one series drawn as points. */
export function SeriesColours({ chart, change, at }: ChartEdit & { at: number }) {
  const [text, setText] = useState('')
  const [asking, ask] = useState(false)
  const [error, setError] = useState('')
  const o = chart.options, c = o.colorScale ?? {}, s = chart.series[at]
  const cells = counted(chart), values = measured(chart)
  if (!takesColours(s, o.view)) return null
  // The ends and the title of a scale of counts mean nothing for another variable.
  const fresh = () => (c.palette || c.reverse || c.bar === false ? drop({ palette: c.palette, reverse: c.reverse, bar: c.bar }) : undefined)
  const edit = (patch: Partial<XYSeries>) => change({ ...chart, options: drop({ ...o, colorScale: !!patch.density === cells ? o.colorScale : fresh() }), series: chart.series.map((v, j) => (at === j ? drop({ ...v, ...patch }) : v)) })
  return (
    <Section name="Density and colour by value">
      <Fields>
        <Choice<'hex' | 'square' | 'values'> name={`Colour of ${s.name}`} setting="colourBy" value={s.density ? s.density.shape ?? 'hex' : s.colorValues || asking ? 'values' : ''}
          set={(v) => {
            setError('')
            ask(v === 'values')
            if (v !== 'values') edit(v ? { density: { ...s.density, shape: v }, colorValues: undefined, xErrors: undefined, yErrors: undefined, band: undefined } : { density: undefined, colorValues: undefined })
          }}
          choices={[['', 'One colour'], ...(values || s.draw === 'both' ? [] : [['hex', 'Number of points in hexagons'], ['square', 'Number of points in squares']] as const), ...(cells ? [] : [['values', 'A third variable']] as const)]} />
        {s.density && <Num name="Cells across the plot" value={s.density.across} placeholder="40" min={10} max={150} step={1} set={(across) => edit({ density: drop({ ...s.density, across }) })} />}
      </Fields>
      {s.colorValues && !asking && <Row><Button action={() => ask(true)}>Replace the values</Button></Row>}
      {asking && (
        <>
          <Area name={`Values for ${s.name}, one line for each of its ${s.points.length} points. A blank line has no value.`} rows={4} value={text} set={setText} error={error || undefined} />
          <Row>
            <Button disabled={!text.trim()} action={() => {
              try {
                change(pasteColorValues(chart, text, at))
                setText('')
                setError('')
                ask(false)
              } catch (err) {
                setError(reason(err))
              }
            }}>
              Apply values
            </Button>
          </Row>
        </>
      )}
    </Section>
  )
}

/** The one scale of colours that all series share. */
export function ColourScaleFields({ chart, change }: ChartEdit) {
  const o = chart.options, c = o.colorScale ?? {}, cells = counted(chart)
  if ((!cells && !measured(chart)) || !chart.series.some((s) => takesColours(s, o.view))) return null
  return (
    <Section name="Colour scale of the chart">
      <ScaleOfColours value={c} set={(colorScale) => change({ ...chart, options: drop({ ...o, colorScale }) })} placeholder={cells ? 'Count' : 'Name (unit)'} />
    </Section>
  )
}
/** The settings of a scale of colours. */
export function ScaleOfColours({ value: c, set: change, placeholder }: { value: ColorScale; set: (scale: ColorScale | undefined) => void; placeholder: string }) {
  const set = (patch: Partial<ColorScale>) => {
    const next = drop({ ...c, ...patch })
    change(Object.keys(next).length ? next : undefined)
  }
  return (
      <Fields>
        <Text name="Scale title" setting="scaleTitle" value={c.label} set={(label) => set({ label })} placeholder={placeholder} />
        <Choice<Palette> name="Palette" value={c.palette} set={(palette) => set({ palette, ...(palette && twoSided.includes(palette) ? {} : { center: undefined }) })} choices={[['', 'Viridis'], ...palettes.filter((v) => v !== 'viridis').map((v) => [v, paletteNames[v]] as const)]} />
        <Choice<'log'> name="Colour steps" value={c.scale} set={(scale) => set({ scale, ...(scale ? Object.fromEntries((['min', 'max', 'center'] as const).filter((k) => (c[k] ?? 1) <= 0).map((k) => [k, undefined])) : {}) })} choices={[['', 'Even'], ['log', 'Log']]} />
        <Num name="Scale from" value={c.min} set={(min) => set({ min })} />
        <Num name="Scale to" value={c.max} set={(max) => set({ max })} />
        {c.palette && twoSided.includes(c.palette) && <Num name="Middle" value={c.center} set={(center) => set({ center })} />}
        <Check name="Reverse" value={c.reverse} set={(reverse) => set({ reverse })} />
        <Check name="Hide the colour bar" value={c.bar === false} set={(v) => set({ bar: v ? false : undefined })} />
      </Fields>
  )
}
/** Cells and third variables of every series, and their scale. */
export function ColourFields(own: ChartEdit) {
  return (
    <>
      {own.chart.series.map((_, i) => <SeriesColours key={i} at={i} {...own} />)}
      <ColourScaleFields {...own} />
    </>
  )
}

type Scale = 'log' | 'time'
/** A change of scale drops the settings the new one cannot have. */
function setScale({ chart, change }: ChartEdit, axis: 'x' | 'y' | 'y2', scale?: Scale) {
  const o = chart.options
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
const patchOptions = ({ chart, change }: ChartEdit, patch: Partial<XYChart['options']>) => change({ ...chart, options: drop({ ...chart.options, ...patch }) })

/** Linear, log or dates for one axis. */
export function ScaleChoice({ axis, ...own }: ChartEdit & { axis: 'x' | 'y' }) {
  const o = own.chart.options, bars = o.view === 'bar'
  if (o.categories || (axis === 'y' && (bars || (o.stacked && o.view === 'line')))) return null
  return axis === 'x'
    ? <Choice<Scale> name="X scale" value={o.xScale} set={(v) => setScale(own, 'x', v)} choices={[['', 'Linear'], ...(bars ? [] : [['log', 'Log']] as const), ['time', 'Dates (UTC)']]} />
    : <Choice<'log'> name="Y scale" value={o.yScale} set={(v) => setScale(own, 'y', v)} choices={[['', 'Linear'], ['log', 'Log']]} />
}
export function NonPositive(own: ChartEdit) {
  const o = own.chart.options
  if (o.categories || (o.xScale !== 'log' && !o.yScale && !o.y2Scale)) return null
  return <Check name="Leave out values at or below zero, and print how many" value={!!o.nonPositive} set={(v) => patchOptions(own, { nonPositive: v ? 'omit' : undefined })} />
}
/** The second Y axis, for the series that are measured on it. */
export function RightAxis(own: ChartEdit) {
  const o = own.chart.options
  if (o.categories || !own.chart.series.some((s) => s.axis)) return null
  return (
    <Section name="Right axis">
      <Fields>
        <Text wide name="Right axis title" setting="y2Label" value={o.y2Label} set={(y2Label) => patchOptions(own, { y2Label })} />
        <Choice<'log'> name="Right scale" value={o.y2Scale} set={(v) => setScale(own, 'y2', v)} choices={[['', 'Linear'], ['log', 'Log']]} />
        <Check name="Reverse the right axis" value={o.y2Reverse} set={(y2Reverse) => patchOptions(own, { y2Reverse })} />
        <Num name="Right minimum" value={o.y2Min} set={(y2Min) => patchOptions(own, { y2Min })} />
        <Num name="Right maximum" value={o.y2Max} set={(y2Max) => patchOptions(own, { y2Max })} />
      </Fields>
    </Section>
  )
}
/** Linear, log and date scales, and the right-hand axis. */
export function ScaleFields(own: ChartEdit) {
  return (
    <>
      <Fields>
        <ScaleChoice axis="x" {...own} />
        <ScaleChoice axis="y" {...own} />
      </Fields>
      <NonPositive {...own} />
      <RightAxis {...own} />
    </>
  )
}

export function ShadeFields({ options: o, start, change }: { options: XYChart['options']; /** The first X, where a range on a date axis begins. */ start: number; change: (patch: Partial<XYChart['options']>) => void }) {
  const shades = o.shades ?? []
  const set = (i: number, patch: Partial<ChartShade>) => change({ shades: shades.map((v, j) => (i === j ? drop({ ...v, ...patch }) : v)) })
  return (
    <Section name="Shaded ranges">
      <Items name="Shaded ranges" items={shades.map((v) => {
        const [from, to] = [v.from, v.to].map((n) => (n === undefined ? 'edge' : place(n, v.axis === 'x' && o.xScale === 'time')))
        return { name: plainText(v.label ?? '') || 'No name', color: v.color ?? '#9aa0a6', state: `${v.axis.toUpperCase()} ${from} to ${to}` }
      })}
        add={(choose) => (
          <Row>
            <Button disabled={shades.length >= 16} action={() => {
              const axis = o.categories || o.xScale === 'time' ? 'y' : 'x'
              const log = axis === 'y' ? o.yScale : o.xScale
              change({ shades: [...shades, { axis, from: log ? 1 : 0, to: log ? 2 : 1 }] })
              choose(shades.length)
            }}>
              Shade a range
            </Button>
          </Row>
        )}>
        {(i) => {
          const v = shades[i], time = v.axis === 'x' && o.xScale === 'time'
          return (
            <>
              <Fields key={i}>
                <Choice<'x' | 'y'> name="Shaded axis" value={v.axis} set={(axis) => set(i, { axis, ...(o.xScale === 'time' ? { from: start, to: undefined } : {}) })} choices={[['x', 'X'], ['y', 'Y']]} />
                <Position name="From" time={time} value={v.from} set={(from) => set(i, { from })} placeholder="Edge" />
                <Position name="To" time={time} value={v.to} set={(to) => set(i, { to })} placeholder="Edge" />
                <Text name="Name in the legend" value={v.label} set={(label) => set(i, { label })} />
                <Colour name="Shade colour" value={v.color} usual="#9aa0a6" set={(color) => set(i, { color })} />
                <Num name="Opacity" value={v.opacity} set={(opacity) => set(i, { opacity })} placeholder="0.25" min={0.05} max={1} step={0.05} />
                <HatchField value={v.hatch} set={(hatch) => set(i, { hatch })} />
              </Fields>
              <Row>
                <Button kind="danger apart" action={() => change({ shades: shades.length > 1 ? shades.filter((_, j) => j !== i) : undefined })}>Remove range</Button>
              </Row>
            </>
          )
        }}
      </Items>
    </Section>
  )
}

/** Turn one method against another into a plot of their differences. */
export function AgreementFields({ chart, change }: ChartEdit) {
  const [error, setError] = useState('')
  const o = chart.options
  if (o.view !== 'scatter' || o.xScale || o.yScale || !chart.series.length || chart.series.some((s) => s.agreement || s.axis)) return null
  const make = (difference: 'absolute' | 'percent') => () => {
    try {
      change(blandAltman(chart, difference))
      setError('')
    } catch (err) {
      setError(reason(err))
    }
  }
  return (
    <Section name="Bland–Altman plot" note="Replaces the two methods with the differences Y − X against their means, with the bias and the limits that hold about 95 % of the differences. Undo or Reset chart brings the pairs back.">
      <Row>
        <Button action={make('absolute')}>Differences</Button>
        <Button action={make('percent')}>Differences in percent</Button>
      </Row>
      {error && <p role="alert">{error}</p>}
    </Section>
  )
}
