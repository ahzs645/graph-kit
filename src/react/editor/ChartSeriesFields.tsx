/** The series of a line, scatter or bar chart: how each is drawn, and its fit. */
import { Fragment } from 'react'
import {
  fitBoxes, fitMethods, markerShapes, moveSeries, reportDashes, seriesStyle,
  type FitLayer, type FitSpace, type MarkerShape, type MarkerStyle, type XYSeries,
} from '../../report.js'
import { dashOf, drawOf } from '../../report-xy.js'
import { Choice, Colour, Dash, Num, Text } from '../fields.js'
import { AgreementFields, ColourFields, SeriesLayerFields } from '../LayerFields.js'
import { Button, Surface } from './surface.js'
import type { Editable } from './types.js'

export function MarkerFields({ value, edit, none }: { value: MarkerStyle; edit: (v: MarkerStyle) => void; none?: boolean }) {
  return (
    <>
      <label>
        Marker
        <select
          value={value.marker ?? ''}
          onChange={(e) => edit({ marker: (e.target.value || undefined) as MarkerShape | undefined, ...(none && !e.target.value ? { open: undefined } : {}) })}
        >
          <option value="">{none ? 'None' : 'Default'}</option>
          {markerShapes.map((shape) => (
            <option key={shape} value={shape}>
              {shape[0].toUpperCase() + shape.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>
          <input type="checkbox" checked={!!value.open} disabled={none && !value.marker} onChange={(e) => edit({ open: e.target.checked || undefined })} /> Open marker
        </span>
      </label>
    </>
  )
}

const fitNames: Record<FitLayer['method'], string> = {
  ols: 'Least squares (OLS)', deming: 'Deming', york: 'York, from the error bars', origin: 'OLS through the origin',
}
export function FitFields({ fit, edit, color, log }: { fit?: FitLayer; edit: (fit?: FitLayer) => void; color: string; log: boolean }) {
  const set = (patch: Partial<FitLayer>) => edit(Object.fromEntries(Object.entries({ ...fit!, ...patch }).filter(([, v]) => v !== undefined)) as unknown as FitLayer)
  return (
    <>
      <label>
        Fitted line
        <select
          value={fit?.method ?? ''}
          onChange={(e) => {
            const { lambda: _, ...rest }: Partial<FitLayer> = fit ?? (log ? { space: 'linear' } : {})
            const method = e.target.value as FitLayer['method']
            edit(method ? { ...rest, method, ...(rest.space && (method === 'york' || method === 'origin') ? { space: 'linear' as const } : {}) } : undefined)
          }}
        >
          <option value="">None</option>
          {fitMethods.map((m) => (
            <option key={m} value={m}>
              {fitNames[m]}
            </option>
          ))}
        </select>
      </label>
      {fit?.method === 'deming' && (
        <label title="Variance of the Y error divided by variance of the X error">
          λ, Y error variance ÷ X error variance
          <input type="number" min={0} step="any" placeholder="1" value={fit.lambda ?? ''} onChange={(e) => edit({ ...fit, lambda: e.target.value ? Number(e.target.value) : undefined })} />
        </label>
      )}
      {fit && (
        <>
          {(fit.method === 'ols' || fit.method === 'deming') && (
            <Choice<FitSpace> name="Fitted in" value={fit.space ?? (log ? 'linear' : undefined)} set={(space) => set({ space })}
              choices={[...(log ? [] : [['', 'Linear space'] as const]), ['linear', log ? 'Linear space' : 'Linear space, and say so'], ['log-log', 'Log–log space'], ['log-y', 'Log of Y'], ['log-x', 'Log of X']]} />
          )}
          <label>
            Statistics
            <select value={fit.box === false ? 'none' : (fit.box ?? '')} onChange={(e) => edit({ ...fit, box: e.target.value === 'none' ? false : ((e.target.value || undefined) as FitLayer['box']) })}>
              <option value="">In a free corner</option>
              {fitBoxes.map((b) => (
                <option key={b} value={b}>
                  {b.replace('inside-', '').replace('-', ' ').replace(/^./, (c) => c.toUpperCase())}
                </option>
              ))}
              <option value="none">Hidden</option>
            </select>
          </label>
          <label>
            <span>
              <input type="checkbox" checked={!!fit.band} onChange={(e) => edit({ ...fit, band: e.target.checked || undefined })} /> 95 % band
            </span>
          </label>
          <Colour name="Fit colour" value={fit.color} usual={color} set={(c) => set({ color: c })} />
          <Dash name="Fit line style" value={fit.dash} usual="" set={(dash) => set({ dash: dash || undefined })} />
          <Num name="Fit width (pt)" value={fit.lineWidthPt} set={(lineWidthPt) => set({ lineWidthPt })} min={0.25} max={6} step={0.25} />
          <Text name="Fit in the legend" value={fit.label} set={(label) => set({ label })} placeholder="With its series" />
        </>
      )}
    </>
  )
}

export function ChartSeriesFields({ chart, onChange, palette }: Editable & { palette?: readonly string[] }) {
  const set = (series: XYSeries[]) => onChange({ ...chart, series })
  const style = (s: XYSeries, i: number) => seriesStyle({ ...dashOf(s, chart.options), color: s.color ?? palette?.[i % palette.length] }, i)
  return (
    <Surface>
      {!chart.series.length && <p>Paste a series in Data to get started.</p>}
      {chart.series.map((s, i) => {
        const patch = (p: Partial<XYSeries>) => set(chart.series.map((v, j) => (j === i ? (Object.fromEntries(Object.entries({ ...v, ...p }).filter(([, u]) => u !== undefined)) as unknown as XYSeries) : v)))
        const move = (to: number) =>
          set(
            moveSeries(
              chart.series.map((v, j) => ({ ...v, ...style(v, j) })),
              i,
              to,
            ),
          )
        return (
          <Fragment key={i}>
          <div className="gk-row">
            <label>
              Series {i + 1}
              <input maxLength={200} value={s.name} onChange={(e) => patch({ name: e.target.value })} />
            </label>
            <label>
              Colour
              <input type="color" value={style(s, i).color} onChange={(e) => patch({ color: e.target.value, colors: undefined })} />
            </label>
            {chart.options.view !== 'bar' && drawOf(s, chart.options.view) !== 'points' && (
              <label>
                Line style
                <select value={style(s, i).dash} onChange={(e) => patch({ dash: e.target.value })}>
                  {reportDashes.map((dash, j) => (
                    <option key={dash} value={dash}>
                      {['Solid', 'Dashed', 'Dotted', 'Long dash-dot', 'Dash-dot', 'Fine dots'][j]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {chart.options.view !== 'bar' && (
              <MarkerFields value={s} edit={patch} none={chart.options.view === 'line' && !s.draw} />
            )}
            {(s.draw ?? (chart.options.view === 'scatter' && 'points')) === 'points' && chart.options.xScale !== 'time' && <FitFields fit={s.fit} edit={(fit) => patch({ fit })} color={style(s, i).color} log={chart.options.xScale === 'log' || !!(s.axis ? chart.options.y2Scale : chart.options.yScale)} />}
            <Button action={() => patch({ color: undefined, colors: undefined, dash: undefined, marker: undefined, open: undefined })}>Default</Button>
            <Button action={() => patch({ hidden: s.hidden ? undefined : true })}>{s.hidden ? 'Show' : 'Hide'}</Button>
            <Button disabled={i === 0} action={() => move(i - 1)}>
              Move up
            </Button>
            <Button disabled={i === chart.series.length - 1} action={() => move(i + 1)}>
              Move down
            </Button>
            <Button action={() => set(chart.series.filter((_, j) => j !== i))}>Remove</Button>
          </div>
          {chart.options.view !== 'bar' && <SeriesLayerFields series={s} view={chart.options.view} stacked={chart.options.stacked} edit={patch} />}
          </Fragment>
        )
      })}
      <ColourFields chart={chart} change={onChange} />
      <AgreementFields chart={chart} change={onChange} />
    </Surface>
  )
}
