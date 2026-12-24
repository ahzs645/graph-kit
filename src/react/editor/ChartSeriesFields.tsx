/** The series of a line, scatter or bar chart: how each is drawn, and its fit. */
import { useState } from 'react'
import {
  fitBoxes, fitMethods, markerShapes, moveSeries, plainText, reportDashes, seriesStyle,
  type FitLayer, type FitSpace, type MarkerShape, type MarkerStyle, type XYSeries,
} from '../../report.js'
import { dashOf, drawOf, takesHatch } from '../../report-xy.js'
import { Check, Choice, Colour, Dash, HatchField, Num, Text } from '../fields.js'
import { AgreementFields, ColourScaleFields, DrawAs, PointLabels, SeriesColours, SeriesPlace, SeriesSizes } from '../LayerFields.js'
import { Button, Fields, Items, Row, Section, Surface } from './surface.js'
import { capital, cornerName, drop, unhatched, type Editable } from './types.js'

export function MarkerFields({ value, edit, none }: { value: MarkerStyle; edit: (v: MarkerStyle) => void; none?: boolean }) {
  return (
    <>
      <Choice<MarkerShape> name="Marker" value={value.marker} set={(marker) => edit({ marker, ...(none && !marker ? { open: undefined } : {}) })}
        choices={[['', none ? 'None' : 'Default'], ...markerShapes.map((shape) => [shape, capital(shape)] as const)]} />
      <Check name="Open marker" value={value.open} disabled={none && !value.marker} set={(open) => edit({ open })} />
    </>
  )
}

const fitNames: Record<FitLayer['method'], string> = {
  ols: 'Least squares (OLS)', deming: 'Deming', york: 'York, from the error bars', origin: 'OLS through the origin',
}
function FitFields({ fit, edit, color, log }: { fit?: FitLayer; edit: (fit?: FitLayer) => void; color: string; log: boolean }) {
  const set = (patch: Partial<FitLayer>) => edit(drop({ ...fit!, ...patch }))
  return (
    <Section name="Fitted line">
      <Fields>
        <Choice<FitLayer['method']> name="Method" value={fit?.method} choices={[['', 'None'], ...fitMethods.map((m) => [m, fitNames[m]] as const)]}
          set={(method) => {
            const { lambda: _, ...rest }: Partial<FitLayer> = fit ?? (log ? { space: 'linear' } : {})
            edit(method ? { ...rest, method, ...(rest.space && (method === 'york' || method === 'origin') ? { space: 'linear' as const } : {}) } : undefined)
          }} />
        {fit?.method === 'deming' && (
          <Num name="λ, Y error variance ÷ X error variance" title="Variance of the Y error divided by variance of the X error" min={0} placeholder="1" value={fit.lambda} set={(lambda) => edit({ ...fit, lambda })} />
        )}
        {fit && (
          <>
            {(fit.method === 'ols' || fit.method === 'deming') && (
              <Choice<FitSpace> name="Fitted in" value={fit.space ?? (log ? 'linear' : undefined)} set={(space) => set({ space })}
                choices={[...(log ? [] : [['', 'Linear space'] as const]), ['linear', log ? 'Linear space' : 'Linear space, and say so'], ['log-log', 'Log–log space'], ['log-y', 'Log of Y'], ['log-x', 'Log of X']]} />
            )}
            <Choice<Exclude<FitLayer['box'], false | undefined> | 'none'> name="Statistics" value={fit.box === false ? 'none' : fit.box} set={(box) => edit({ ...fit, box: box === 'none' ? false : box })}
              choices={[['', 'In a free corner'], ...fitBoxes.map((b) => [b, cornerName(b)] as const), ['none', 'Hidden']]} />
            <Check name="95 % band" value={fit.band} set={(band) => edit({ ...fit, band })} />
            <Colour name="Fit colour" value={fit.color} usual={color} set={(c) => set({ color: c })} />
            <Dash name="Fit line style" value={fit.dash} usual="" set={(dash) => set({ dash: dash || undefined })} />
            <Num name="Fit width (pt)" value={fit.lineWidthPt} set={(lineWidthPt) => set({ lineWidthPt })} min={0.25} max={6} step={0.25} />
            <Text name="Fit in the legend" value={fit.label} set={(label) => set({ label })} placeholder="With its series" />
          </>
        )}
      </Fields>
    </Section>
  )
}

export function ChartSeriesFields({ chart, onChange, palette }: Editable & { palette?: readonly string[] }) {
  const [chosen, choose] = useState(0)
  const { view, stacked } = chart.options
  const set = (series: XYSeries[]) => onChange({ ...chart, series })
  const style = (s: XYSeries, i: number) => seriesStyle({ ...dashOf(s, chart.options), color: s.color ?? palette?.[i % palette.length] }, i)
  if (!chart.series.length) return <Surface><p>Paste a series in Data to get started.</p></Surface>
  return (
    <Surface>
      <Section name={`Series · ${chart.series.length}`} setting="series">
        <Items name="Series" list="series" chosen={chosen} onChoose={choose}
          items={chart.series.map((s, i) => ({ name: plainText(s.name) || `Series ${i + 1}`, color: style(s, i).color, ...(s.hidden ? { state: 'Hidden' } : {}) }))}>
          {(i) => {
            const s = chart.series[i], bars = view === 'bar'
            const patch = (p: Partial<XYSeries>) => set(unhatched(chart.series.map((v, j) => (j === i ? drop({ ...v, ...p }) : v)), chart.options))
            const move = (to: number) => {
              set(moveSeries(chart.series.map((v, j) => ({ ...v, ...style(v, j) })), i, to))
              choose(to)
            }
            const layer = { series: s, view, stacked, edit: patch }
            return (
              <>
                <Row>
                  <Button action={() => patch({ hidden: s.hidden ? undefined : true })}>{s.hidden ? 'Show' : 'Hide'}</Button>
                  <Button disabled={i === 0} action={() => move(i - 1)}>Move up</Button>
                  <Button disabled={i === chart.series.length - 1} action={() => move(i + 1)}>Move down</Button>
                  <Button kind="danger apart" action={() => set(chart.series.filter((_, j) => j !== i))}>Remove</Button>
                </Row>
                <Fields key={i}>
                  <Text wide name={`Name of series ${i + 1}`} setting="seriesName" value={s.name} set={(name = '') => patch({ name })} />
                  <Colour name="Colour" setting="seriesColour" value={style(s, i).color} usual="#000000" set={(color) => patch({ color, colors: undefined })} />
                  {!bars && <DrawAs {...layer} />}
                  {!bars && drawOf(s, view) !== 'points' && (
                    <Choice name="Line style" value={style(s, i).dash} set={(dash = '') => patch({ dash })}
                      choices={reportDashes.map((dash, j) => [dash, ['Solid', 'Dashed', 'Dotted', 'Long dash-dot', 'Dash-dot', 'Fine dots'][j]] as const)} />
                  )}
                  {!bars && <MarkerFields value={s} edit={patch} none={view === 'line' && !s.draw} />}
                  {!bars && <SeriesSizes {...layer} />}
                  {takesHatch(s, chart.options) && <HatchField value={s.hatch} set={(hatch) => patch({ hatch })} />}
                </Fields>
                <Row>
                  <Button help="The colour, line style, marker and hatching that the series had by default" action={() => patch({ color: undefined, colors: undefined, dash: undefined, marker: undefined, open: undefined, hatch: undefined })}>Default look</Button>
                </Row>
                {(s.draw ?? (view === 'scatter' && 'points')) === 'points' && chart.options.xScale !== 'time' && (
                  <FitFields key={'fit' + i} fit={s.fit} edit={(fit) => patch({ fit })} color={style(s, i).color} log={chart.options.xScale === 'log' || !!(s.axis ? chart.options.y2Scale : chart.options.yScale)} />
                )}
                <SeriesColours key={'colours' + i} chart={chart} change={onChange} at={i} />
                {!bars && <SeriesPlace key={'place' + i} {...layer} />}
                {!bars && <PointLabels key={'labels' + i} {...layer} />}
              </>
            )
          }}
        </Items>
      </Section>
      <ColourScaleFields chart={chart} change={onChange} />
      <AgreementFields chart={chart} change={onChange} />
    </Surface>
  )
}
