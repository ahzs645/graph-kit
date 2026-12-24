/** The view, axes, labels, lines and size of a line, scatter or bar chart. */
import type { ReactNode } from 'react'
import { Check, Choice, Colour, Dash, Num, Position, Text } from '../fields.js'
import { CountFields } from './SplitFields.js'
import { NonPositive, RightAxis, ScaleChoice, ShadeFields } from '../LayerFields.js'
import { plainText } from '../../report.js'
import { Button, Fields, Items, Row, Section, Surface } from './surface.js'
import { changeOptions, place, type Editable, type Options } from './types.js'

export const labelHint = <>Write _{'{2.5}'} for a subscript, ^{'{-3}'} for a superscript and *{'{x}'} for italics in any label.</>

/** What the measurements are drawn as. */
export function ViewFields({ chart, onChange }: Editable) {
  const o = chart.options
  const change = (patch: Partial<Options>) => changeOptions({ chart, onChange }, patch)
  const flag = (key: 'horizontal' | 'stacked' | 'dataLabels', name: string) => <Check name={name} value={o[key]} set={(v) => change({ [key]: v })} />
  return (
    <Fields>
      <Choice<Options['view']> name="View" value={o.view} disabled={!!o.categories} choices={[['line', 'Line'], ['scatter', 'Scatter'], ['bar', 'Bars']]}
        title={o.categories ? 'A category table is drawn as bars.' : undefined}
        set={(v) => {
          const view = v!
          change({
            view, horizontal: undefined, stacked: undefined, dataLabels: undefined, maxGap: undefined,
            ...(view === 'bar' ? { xScale: o.xScale === 'time' ? 'time' : undefined, yScale: undefined, nonPositive: undefined, y2Label: undefined, y2Min: undefined, y2Max: undefined, y2Scale: undefined, y2Reverse: undefined } : {}),
          })
        }} />
      {o.view === 'bar' && (
        <>
          {flag('horizontal', 'Horizontal')}
          {flag('stacked', 'Stacked')}
          {flag('dataLabels', 'Data labels')}
        </>
      )}
      {o.view === 'line' && (
        <>
          {!o.stacked && (o.xScale === 'time'
            ? <Num name="Break line for gaps above (days)" value={o.maxGap && o.maxGap / 864e5} min={0} set={(v) => change({ maxGap: v ? v * 864e5 : undefined })} />
            : <Num name="Break line for X gaps above" value={o.maxGap} min={0} set={(maxGap) => change({ maxGap })} />)}
          {!o.yScale && <Check name="Stack the series as areas" value={o.stacked} set={(stacked) => change({ stacked, ...(stacked ? { maxGap: undefined } : {}) })} />}
        </>
      )}
    </Fields>
  )
}

export function TitleFields({ chart, onChange }: Editable) {
  const o = chart.options
  return (
    <>
      <Text name="Title" value={o.title} set={(title) => changeOptions({ chart, onChange }, { title })} />
      <Text name="Accessible description" value={o.description} set={(description) => changeOptions({ chart, onChange }, { description })} title="For readers who cannot see the figure" />
    </>
  )
}
export const LegendField = ({ chart, onChange }: Editable) => (
  <Choice<Options['legend']> name="Legend" setting="chartLegend" value={chart.options.legend} choices={[['bottom', 'Bottom'], ['right', 'Right'], ['none', 'None']]}
    set={(legend) => changeOptions({ chart, onChange }, { legend: legend! })} />
)
export const GridField = ({ chart, onChange }: Editable) => <Check name="Grid lines" value={chart.options.grid} set={(grid) => changeOptions({ chart, onChange }, { grid })} />

/** Own ticks of one axis, in place of the even steps. */
function TickFields({ chart, onChange, axis }: Editable & { axis: 'x' | 'y' }) {
  const o = chart.options, key = `${axis}Ticks` as const, entries = o[key] ?? []
  if (axis === 'y' ? o.yStep : o.categories || o.xStep) return null
  const time = o.xScale === 'time' && axis === 'x', start = chart.series[0]?.points[0]?.[0] ?? 0, name = axis.toUpperCase()
  const change = (next: typeof entries) => changeOptions({ chart, onChange }, { [key]: next.length ? next : undefined })
  return (
    <Section name={`${name} tick labels`} note={entries.length ? undefined : 'Automatic. Add ticks to choose the places and the words yourself.'}>
      {entries.length > 0 && (
        <ul className="gk-rows">
          {entries.map((t, j) => (
            <li key={j}>
              <Position hideLabel name={`Position of ${name} tick ${j + 1}`} time={time} value={t.value} set={(v) => change(entries.map((p, k) => (j === k ? { ...p, value: v ?? 0 } : p)))} />
              <Text hideLabel name={`Label of ${name} tick ${j + 1}`} placeholder="Tick label" value={t.label} set={(label = '') => change(entries.map((p, k) => (j === k ? { ...p, label } : p)))} />
              <Button kind="danger" label={`Remove ${name} tick ${j + 1}`} action={() => change(entries.filter((_, k) => k !== j))}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <Row>
        <Button disabled={entries.length >= 101}
          action={() => change([...entries, { value: time ? (entries.at(-1)?.value ?? start - 864e5) + 864e5 : (entries.at(-1)?.value ?? -1) + 1, label: '' }])}>
          Add {name} tick
        </Button>
      </Row>
    </Section>
  )
}

export function AxesFields({ chart, onChange }: Editable) {
  const o = chart.options, time = o.xScale === 'time'
  const change = (patch: Partial<Options>) => changeOptions({ chart, onChange }, patch)
  return (
    <>
      <Section name="X axis">
        <Fields>
          <Text wide name="X axis title" setting="xLabel" value={o.xLabel} set={(xLabel) => change({ xLabel })} />
          <ScaleChoice chart={chart} change={onChange} axis="x" />
          <Check name="Reverse the X axis" title={'Runs from high to low, such as wavenumbers'} value={o.xReverse} set={(xReverse) => change({ xReverse })} />
          {!o.categories && (
            <>
              <Position name="X minimum" setting="xMin" time={time} value={o.xMin} set={(xMin) => change({ xMin })} />
              <Position name="X maximum" time={time} value={o.xMax} set={(xMax) => change({ xMax })} />
              {!o.xTicks && !o.xScale && <Num name="X interval" value={o.xStep} min={0} set={(xStep) => change({ xStep })} />}
            </>
          )}
        </Fields>
        <TickFields chart={chart} onChange={onChange} axis="x" />
      </Section>
      <Section name="Y axis">
        <Fields>
          <Text wide name="Y axis title" setting="yLabel" value={o.yLabel} set={(yLabel) => change({ yLabel })} />
          <ScaleChoice chart={chart} change={onChange} axis="y" />
          <Check name="Reverse the Y axis" title={'Runs from high to low, such as depth or pressure'} value={o.yReverse} set={(yReverse) => change({ yReverse })} />
          <Num name="Y minimum" setting="yMin" value={o.yMin} set={(yMin) => change({ yMin })} />
          <Num name="Y maximum" value={o.yMax} set={(yMax) => change({ yMax })} />
          {!o.yTicks && !o.yScale && <Num name="Y interval" value={o.yStep} min={0} set={(yStep) => change({ yStep })} />}
          <Choice<NonNullable<Options['yFormat']>> name="Values" value={o.yFormat ?? 'number'} set={(yFormat) => change({ yFormat })}
            choices={[['number', 'Number'], ['percent', 'Percent (25 = 25%)'], ['currency', 'CAD']]} />
        </Fields>
        <TickFields chart={chart} onChange={onChange} axis="y" />
      </Section>
      <RightAxis chart={chart} change={onChange} />
      <NonPositive chart={chart} change={onChange} />
    </>
  )
}

/** Straight lines across the plot at one X or Y. */
export function LineFields({ chart, onChange }: Editable) {
  const o = chart.options, time = o.xScale === 'time', start = chart.series[0]?.points[0]?.[0] ?? 0, lines = o.annotations ?? []
  const change = (annotations: Options['annotations']) => changeOptions({ chart, onChange }, { annotations })
  return (
    <Section name="Reference lines">
      <Items name="Reference lines" items={lines.map((a) => ({ name: plainText(a.label) || 'No label', color: a.color ?? o.axisColor ?? '#000000', state: a.axis.toUpperCase() + ' = ' + place(a.value, time && a.axis === 'x') }))}
        add={(choose) => (
          <Row>
            <Button disabled={lines.length >= 16} action={() => { change([...lines, { axis: 'y', value: 0, label: 'Reference' }]); choose(lines.length) }}>Add reference line</Button>
          </Row>
        )}>
        {(i) => {
          const a = lines[i], edit = (patch: Partial<typeof a>) => change(lines.map((v, j) => (j === i ? { ...v, ...patch } : v)))
          return (
            <>
              <Fields key={i}>
                <Choice<'x' | 'y'> name="Axis" value={a.axis} choices={[['y', 'Y'], ['x', 'X']]} set={(axis) => edit({ axis: axis!, ...(time ? { value: axis === 'x' ? start : 0 } : {}) })} />
                <Position name="Position" time={time && a.axis === 'x'} value={a.value} set={(value = 0) => edit({ value })} />
                <Text name="Annotation" value={a.label} set={(label = '') => edit({ label })} />
                <Dash value={a.dash} usual="4 3" set={(dash) => edit({ dash })} />
                <Colour name="Line colour" value={a.color} usual={o.axisColor ?? '#000000'} set={(color) => edit({ color })} />
              </Fields>
              <Row>
                <Button kind="danger apart" action={() => change(lines.filter((_, j) => j !== i))}>Remove line</Button>
              </Row>
            </>
          )
        }}
      </Items>
    </Section>
  )
}

export const RangeFields = ({ chart, onChange }: Editable) => (
  <ShadeFields options={chart.options} start={chart.series[0]?.points[0]?.[0] ?? 0} change={(patch) => changeOptions({ chart, onChange }, patch)} />
)

export function SizeFields({ chart, onChange, note }: Editable & { note?: ReactNode }) {
  const o = chart.options
  const change = (patch: Partial<Options>) => changeOptions({ chart, onChange }, patch)
  const sizes = ['900x480', '720x460', '600x380', '900x640', '640x640'], own = o.width + 'x' + o.height
  return (
    <Section name="Size and typography" note={note}>
      <Fields>
        <Choice name="Size preset" value={sizes.includes(own) ? own : ''} choices={[['', 'Custom'], ...sizes.map((v) => [v, v.replace('x', ' × ')] as const)]}
          set={(v = '') => {
            const [width, height] = v.split('x').map(Number)
            if (width && height) change({ width, height })
          }} />
        <Num name="Width" value={o.width} min={320} max={2400} set={(width) => change({ width })} />
        <Num name="Height" value={o.height} min={200} max={1800} set={(height) => change({ height })} />
        <Num name="Axis title size" value={o.axisTitleSize} min={9} max={28} set={(axisTitleSize) => change({ axisTitleSize })} />
        <Num name="Tick size" value={o.tickLabelSize} min={9} max={28} set={(tickLabelSize) => change({ tickLabelSize })} />
        <Colour name="Axis colour" value={o.axisColor} usual="#000000" set={(axisColor) => change({ axisColor })} />
      </Fields>
      <Row>
        <Button help="For the axis colour, the axis titles and the ticks" action={() => change({ axisColor: undefined, axisTitleSize: undefined, tickLabelSize: undefined })}>Use defaults</Button>
      </Row>
    </Section>
  )
}

/** All of these under each other, for a host with its own dialog. The editor deals them out over its parts. */
export function ChartStyleFields({ chart, onChange }: Editable) {
  const own = { chart, onChange }
  return (
    <Surface>
      <Section name="Chart" note={labelHint}>
        <ViewFields {...own} />
        <Fields>
          <TitleFields {...own} />
          <LegendField {...own} />
          <GridField {...own} />
        </Fields>
      </Section>
      <AxesFields {...own} />
      <LineFields {...own} />
      <RangeFields {...own} />
      {chart.series.length > 0 && <CountFields {...own} />}
      <SizeFields {...own} />
    </Surface>
  )
}
