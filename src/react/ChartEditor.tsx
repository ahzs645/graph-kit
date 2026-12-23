import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { categorySheet, chartTable, openFigure, openXYChart, pasteMeasurements } from '../editor.js'
import {
  analysisCsv,
  analysisRows,
  readFigure,
  type Figure,
  type Panel,
  chartCsv,
  moveSeries,
  renderChartSvg,
  reportDashes,
  seriesStyle,
  svgDataUrl,
  type XYChart,
  type XYSeries,
  crossPlot,
  fitBoxes,
  fitMethods,
  type FitLayer,
  type Inset,
  type FitSpace,
  markerShapes,
  type MarkerShape,
  type MarkerStyle,
  plainText,
  isCrossPlot,
  publicationFieldsFor,
  publicationFor,
  publicationTarget,
  publicationValue,
  type Publication,
  type PublicationAspect,
  type PublicationField,
  type ReferenceLine,
} from '../report.js'
import { dashOf, drawOf } from '../report-xy.js'
import { printPages, type WritePdf, type FigurePage } from '../print.js'
import { rasterizeSvg } from '../report-browser.js'
import { pageSettings, panelGrid, type PlainFigure } from '../report.js'
import { Check, Choice, Colour, Dash, Num, Position, Text } from './fields.js'
import { sizedSvg, svgToPdf, type PdfFonts } from '../report-export.js'
import { hasExampleData } from '../examples.js'
import { ChartPicker } from './ChartPicker.js'
import type { CheckOptions } from '../report-check.js'
import { FigureCheck } from './FigureCheck.js'
import { type NamedChart, GridFields, panelName } from './GridFields.js'
import { BoxFields, PasteBoxes } from './BoxFields.js'
import { AgreementFields, ColourFields, ScaleFields, SeriesLayerFields, ShadeFields } from './LayerFields.js'

type Editable = { chart: XYChart; onChange: (chart: XYChart) => void }
const styles = `
.gk-editor{font:inherit;font-size:14px;line-height:1.45;text-align:left;min-width:0;color:inherit}
.gk-editor *{box-sizing:border-box}
.gk-editor .gk-kinds{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.6rem;margin:.6rem 0}
.gk-editor .gk-kinds button{display:flex;flex-direction:column;gap:.4rem;padding:.5rem;text-align:left;font-weight:400;height:auto}
.gk-editor .gk-kinds img{width:100%;height:6.5rem;object-fit:contain;background:#fff;border-radius:3px}
.gk-editor .gk-row{display:flex;flex-wrap:wrap;align-items:end;gap:.55rem;margin:.6rem 0}
.gk-editor label{display:grid;flex:1 1 8rem;gap:.24rem;font-size:.88em;min-width:0}
.gk-editor :is(input,select,textarea,button){color:inherit;background:transparent;font:inherit;border:1px solid currentColor;border-color:color-mix(in srgb,currentColor 32%,transparent);border-radius:.4rem;padding:.42rem .55rem;max-width:100%;min-width:0}
.gk-editor :is(textarea,select,input:not([type=checkbox])){width:100%}
.gk-editor :is(option,input[type=color]){color:CanvasText;background:Canvas}
.gk-editor input[type=color]{padding:.15rem;height:2.35rem}
.gk-editor button,.gk-editor summary{cursor:pointer;font-weight:600}
.gk-editor button:disabled{opacity:.5;cursor:default}
.gk-editor button:enabled:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
.gk-editor details{padding:.55rem 0;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.gk-editor img{display:block;width:100%;max-height:42vh;object-fit:contain;background:white}
.gk-editor table{font-size:inherit;text-align:left;width:100%;border-collapse:collapse}
.gk-editor th,.gk-editor td{padding:.25rem;border-bottom:1px solid color-mix(in srgb,currentColor 15%,transparent)}
.gk-editor [role=alert]{border-left:.25rem solid #d58337;padding-left:.7rem}
`
function Surface({ children }: { children: ReactNode }) {
  return (
    <div className="gk-editor">
      <style>{styles}</style>
      {children}
    </div>
  )
}
function Button({ children, action, disabled }: { children: ReactNode; action: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={action}>
      {children}
    </button>
  )
}

export function ChartTable({ chart }: { chart: Figure }) {
  if (chart.kind !== 'grid') return <PlainTable chart={chart} />
  return (
    <>
      {chart.panels.map((p, i) => (
        <PlainTable key={i} chart={p.figure} name={panelName(p, i)} />
      ))}
    </>
  )
}
function PlainTable({ chart, name }: { chart: PlainFigure; name?: string }) {
  const [page, setPage] = useState(0)
  const { headers, rows } = useMemo(() => {
    if (chart.kind === 'xy' || chart.kind === 'distribution') return chartTable(chart)
    const [columns, ...values] = analysisRows(chart)
    return { headers: columns.map(String), rows: values }
  }, [chart])
  if (!rows.length) return null
  const start = Math.min(page, Math.floor((rows.length - 1) / 50)) * 50
  return (
    <Surface>
      <details>
        <summary>
          {name ? name + ' · ' : ''}Data table · {rows.length} readings
        </summary>
        <div style={{ overflow: 'auto', maxHeight: '22rem' }}>
          <table>
            <caption>{plainText(chart.options.title || 'Visible series')} · original values</caption>
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={i} scope="col">
                    {plainText(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(start, start + 50).map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) =>
                    j === 0 ? (
                      <th key={j} scope="row">
                        {typeof c === 'string' ? plainText(c) : c}
                      </th>
                    ) : (
                      <td key={j}>{typeof c === 'string' ? plainText(c) : c}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 50 && (
          <div className="gk-row">
            <Button disabled={!start} action={() => setPage(start / 50 - 1)}>
              Previous
            </Button>
            <span aria-live="polite">
              {start + 1}–{Math.min(start + 50, rows.length)} of {rows.length}
            </span>
            <Button disabled={start + 50 >= rows.length} action={() => setPage(start / 50 + 1)}>
              Next
            </Button>
          </div>
        )}
      </details>
    </Surface>
  )
}

type Options = XYChart['options']
export function ChartStyleFields({ chart, onChange }: Editable) {
  const o = chart.options
  function change(patch: Partial<Options>) {
    const options = { ...o, ...patch }
    for (const key of Object.keys(options) as (keyof Options)[]) if (options[key] === undefined) delete options[key]
    // A setting such as equal axes does not survive a change to bars.
    const publication = chart.publication && publicationFor(options.view, chart.publication)
    const series = options.view === 'scatter' || options.view === chart.options.view ? chart.series
      : chart.series.map((s) => {
        const { fit, density, colorValues, agreement, ...rest } = s
        if (options.view === 'line') return s.draw === 'points' ? s : s.draw === 'both' && colorValues ? { ...rest, colorValues } : rest
        // Bars keep nothing that belongs to points and lines.
        const { draw: _d, order: _o, lineWidthPt: _w, markerSizePt: _m, labels: _l, band: _b, axis: _a, opacity: _p, ...bar } = rest
        return bar
      })
    onChange({ ...chart, series, options, ...(publication ? { publication } : {}) })
  }
  const numeric = (key: keyof Options, name: string, min?: number, max?: number) => (
    <label>
      {name}
      <input
        type="number"
        step="any"
        min={min}
        max={max}
        placeholder="Auto"
        value={String(o[key] ?? '')}
        onChange={(e) => change({ [key]: e.target.value ? Number(e.target.value) : undefined })}
      />
    </label>
  )
  const flag = (key: 'horizontal' | 'stacked' | 'dataLabels' | 'grid', name: string) => (
    <label>
      <span>
        <input type="checkbox" checked={!!o[key]} onChange={(e) => change({ [key]: e.target.checked || undefined })} />{' '}
        {name}
      </span>
    </label>
  )
  const time = o.xScale === 'time', start = chart.series[0]?.points[0]?.[0] ?? 0
  return (
    <Surface>
      <div className="gk-row">
        <label>
          View
          <select
            value={o.view}
            disabled={!!o.categories}
            onChange={(e) => {
              const view = e.target.value as Options['view']
              change({
                view, horizontal: undefined, stacked: undefined, dataLabels: undefined, maxGap: undefined,
                ...(view === 'bar' ? { xScale: o.xScale === 'time' ? 'time' : undefined, yScale: undefined, nonPositive: undefined, y2Label: undefined, y2Min: undefined, y2Max: undefined, y2Scale: undefined } : {}),
              })
            }}
          >
            <option value="line">Line</option>
            <option value="scatter">Scatter</option>
            <option value="bar">Bars</option>
          </select>
        </label>
        <label>
          Legend
          <select value={o.legend} onChange={(e) => change({ legend: e.target.value as Options['legend'] })}>
            <option value="bottom">Bottom</option>
            <option value="right">Right</option>
            <option value="none">None</option>
          </select>
        </label>
        <label>
          Values
          <select
            value={o.yFormat ?? 'number'}
            onChange={(e) => change({ yFormat: e.target.value as Options['yFormat'] })}
          >
            <option value="number">Number</option>
            <option value="percent">Percent (25 = 25%)</option>
            <option value="currency">CAD</option>
          </select>
        </label>
      </div>
      <div className="gk-row">
        {flag('grid', 'Grid')}
        {o.view === 'bar' && (
          <>
            {flag('horizontal', 'Horizontal')}
            {flag('stacked', 'Stacked')}
            {flag('dataLabels', 'Data labels')}
          </>
        )}
      </div>
      <div className="gk-row">
        {(['title', 'description'] as const).map((key, i) => (
          <label key={key}>
            {i ? 'Accessible description' : 'Title'}
            <input
              maxLength={200}
              value={o[key] ?? ''}
              onChange={(e) => change({ [key]: e.target.value || undefined })}
            />
          </label>
        ))}
      </div>
      <div className="gk-row">
        {(['xLabel', 'yLabel'] as const).map((key, i) => (
          <label key={key}>
            {i ? 'Y' : 'X'} axis title
            <input
              maxLength={200}
              value={o[key] ?? ''}
              onChange={(e) => change({ [key]: e.target.value || undefined })}
            />
          </label>
        ))}
      </div>
      <p>Write _{"{2.5}"} for a subscript, ^{"{-3}"} for a superscript and *{"{x}"} for italics in any label.</p>
      <details>
        <summary>Axes, intervals and reference lines</summary>
        <ScaleFields chart={chart} change={onChange} />
        {!o.categories && (
          <div className="gk-row">
            <Position name="X minimum" time={time} value={o.xMin} set={(xMin) => change({ xMin })} />
            <Position name="X maximum" time={time} value={o.xMax} set={(xMax) => change({ xMax })} />
            {!o.xTicks && !o.xScale && numeric('xStep', 'X interval', 0)}
          </div>
        )}
        <div className="gk-row">
          {numeric('yMin', 'Y minimum')}
          {numeric('yMax', 'Y maximum')}
          {!o.yTicks && !o.yScale && numeric('yStep', 'Y interval', 0)}
        </div>
        {o.view === 'line' && (
          <div className="gk-row">
            {!o.stacked && (time
              ? <Num name="Break line for gaps above (days)" value={o.maxGap && o.maxGap / 864e5} min={0} set={(v) => change({ maxGap: v ? v * 864e5 : undefined })} />
              : numeric('maxGap', 'Break line for X gaps above', 0))}
            {!o.yScale && (
              <Check name="Stack the series as areas" value={o.stacked} set={(stacked) => change({ stacked, ...(stacked ? { maxGap: undefined } : {}) })} />
            )}
          </div>
        )}
        {(['xTicks', 'yTicks'] as const).map((key, i) => {
          const entries = o[key] ?? []
          if (i ? o.yStep : o.categories || o.xStep) return null
          const axis = i ? 'Y' : 'X'
          return (
            <details key={key}>
              <summary>{axis} tick labels</summary>
              {entries.map((t, j) => (
                <div className="gk-row" key={j}>
                  <Position name="Position" time={time && !i} value={t.value} set={(v) => change({ [key]: entries.map((p, k) => (j === k ? { ...p, value: v ?? 0 } : p)) })} />
                  <label>
                    Tick label
                    <input
                      value={t.label}
                      maxLength={200}
                      onChange={(e) =>
                        change({ [key]: entries.map((p, k) => (j === k ? { ...p, label: e.target.value } : p)) })
                      }
                    />
                  </label>
                  <Button
                    action={() => change({ [key]: entries.length > 1 ? entries.filter((_, k) => k !== j) : undefined })}
                  >
                    Remove tick
                  </Button>
                </div>
              ))}
              <Button
                disabled={entries.length >= 101}
                action={() => change({ [key]: [...entries, { value: time && !i ? (entries.at(-1)?.value ?? start - 864e5) + 864e5 : (entries.at(-1)?.value ?? -1) + 1, label: '' }] })}
              >
                Add {axis} tick
              </Button>
            </details>
          )
        })}
        {o.annotations?.map((a, i) => (
          <div className="gk-row" key={i}>
            <label>
              Axis
              <select
                value={a.axis}
                onChange={(e) =>
                  change({
                    annotations: o.annotations?.map((v, j) =>
                      j === i ? { ...v, axis: e.target.value as 'x' | 'y', ...(time ? { value: e.target.value === 'x' ? start : 0 } : {}) } : v,
                    ),
                  })
                }
              >
                <option value="y">Y</option>
                <option value="x">X</option>
              </select>
            </label>
            <Position name="Position" time={time && a.axis === 'x'} value={a.value} set={(value = 0) => change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, value } : v)) })} />
            <label>
              Annotation
              <input
                maxLength={200}
                value={a.label}
                onChange={(e) =>
                  change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, label: e.target.value } : v)) })
                }
              />
            </label>
            <Dash value={a.dash} usual="4 3" set={(dash) => change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, dash } : v)) })} />
            <Colour name="Line colour" value={a.color} usual={o.axisColor ?? '#000000'} set={(color) => change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, color } : v)) })} />
            <Button action={() => change({ annotations: o.annotations?.filter((_, j) => j !== i) })}>
              Remove line
            </Button>
          </div>
        ))}
        <Button
          disabled={(o.annotations?.length ?? 0) >= 16}
          action={() =>
            change({ annotations: [...(o.annotations ?? []), { axis: 'y', value: 0, label: 'Reference' }] })
          }
        >
          Add reference line
        </Button>
        <ShadeFields options={o} start={start} change={change} />
      </details>
      <details>
        <summary>Size and typography</summary>
        <div className="gk-row">
          <label>
            Size preset
            <select
              value={o.width + 'x' + o.height}
              onChange={(e) => {
                const [width, height] = e.target.value.split('x').map(Number)
                if (width && height) change({ width, height })
              }}
            >
              <option value="">Custom</option>
              {['900x480', '720x460', '600x380', '900x640', '640x640'].map((v) => (
                <option key={v} value={v}>
                  {v.replace('x', ' × ')}
                </option>
              ))}
            </select>
          </label>
          {numeric('width', 'Width', 320, 2400)}
          {numeric('height', 'Height', 200, 1800)}
        </div>
        <div className="gk-row">
          {numeric('axisTitleSize', 'Axis title size', 9, 28)}
          {numeric('tickLabelSize', 'Tick size', 9, 28)}
          <label>
            Axis colour
            <input
              type="color"
              value={o.axisColor ?? '#000000'}
              onChange={(e) => change({ axisColor: e.target.value })}
            />
          </label>
          <Button action={() => change({ axisColor: undefined, axisTitleSize: undefined, tickLabelSize: undefined })}>
            Use defaults
          </Button>
        </div>
      </details>
    </Surface>
  )
}

/** Controls for a figure's printed form, for use beside a host's own chart fields. They come from publicationFields. */
export function PublicationFields<F extends Figure>({ chart, onChange, page: panel }: {
  chart: F
  onChange: (chart: F) => void
  /** Settings of the grid this figure is a panel of. The page's own are left out here and the others are the defaults. */
  page?: Publication
}) {
  const target = publicationTarget(chart)
  const p: Publication = chart.publication ?? {}
  const preset = p.preset ?? 'screen'
  function set(next: Publication, extra: Partial<F> = {}) {
    const { publication: _, ...rest } = { ...chart, ...extra }
    const entries = Object.entries(next).filter(([, v]) => v !== undefined)
    onChange((entries.length ? { ...rest, publication: Object.fromEntries(entries) } : rest) as F)
  }
  const number = (name: string, value: number | undefined, edit: (v: number | undefined) => void, more = {}) => (
    <label>
      {name}
      <input
        type="number"
        step="any"
        placeholder="Auto"
        value={value ?? ''}
        onChange={(e) => edit(e.target.value ? Number(e.target.value) : undefined)}
        {...more}
      />
    </label>
  )
  const pairs = target === 'line' || target === 'scatter' || target === 'panels'

  function control(f: PublicationField) {
    const value = p[f.key]
    const patch = (v: unknown) => set({ ...p, [f.key]: v })
    const own = panel ? (publicationValue(panel, f.key) as string | number | boolean | null) : f.default[preset]
    const name = f.label + (f.unit ? ` (${f.unit})` : '')
    if (f.control === 'number')
      return (
        <div key={f.key} style={{ display: 'contents' }}>
          {number(name, value as number | undefined, patch, {
            min: f.min, max: f.max, title: f.help, placeholder: own === null ? 'Auto' : String(own),
            ...(f.suggestions ? { list: 'gk-' + f.key } : {}),
          })}
          {f.suggestions && (
            <datalist id={'gk-' + f.key}>
              {f.suggestions.map((s) => (
                <option key={s.value} value={s.value} label={s.label} />
              ))}
            </datalist>
          )}
        </div>
      )
    if (f.control === 'text')
      return (
        <label key={f.key} title={f.help}>
          {name}
          <input maxLength={f.maxLength} placeholder={own === null ? '' : String(own)} value={(value as string) ?? ''} onChange={(e) => patch(e.target.value || undefined)} />
        </label>
      )
    if (f.control === 'toggle')
      return (
        <label key={f.key} title={f.help}>
          <span>
            <input type="checkbox" checked={(value ?? own) === true} onChange={(e) => patch(e.target.checked)} /> {name}
          </span>
        </label>
      )
    if (f.control === 'choice')
      return (
        <label key={f.key} title={f.help}>
          {name}
          <select value={(value as string) ?? ''} onChange={(e) => patch(e.target.value || undefined)}>
            <option value="">Default · {f.choices!.find((c) => c.value === own)?.label ?? 'as the chart'}</option>
            {f.choices!.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )
    if (f.control === 'aspect') {
      const aspect = p.aspect ?? { mode: 'free' as const }
      return (
        <div key={f.key} style={{ display: 'contents' }}>
          <label title={f.help}>
            {name}
            <select
              value={aspect.mode}
              onChange={(e) => {
                const mode = e.target.value as PublicationAspect['mode']
                patch(mode === 'free' ? undefined : mode === 'equal' ? { mode } : { mode, ratio: 'ratio' in aspect ? aspect.ratio : 1 })
              }}
            >
              {f.choices!.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {'ratio' in aspect &&
            number(aspect.mode === 'panel' ? 'Width ÷ height' : 'Y unit ÷ X unit', aspect.ratio || undefined, (ratio) => patch({ ...aspect, ratio: ratio ?? 0 }), {
              step: f.step, placeholder: '1.5', ...(aspect.mode === 'panel' ? { min: f.min, max: f.max } : { step: 'any', min: 0 }),
            })}
        </div>
      )
    }
    return null
  }
  const lines = p.referenceLines ?? []
  const setLines = (next: ReferenceLine[]) => set({ ...p, referenceLines: next.length ? next : undefined })
  const fields = publicationFieldsFor(target).filter((f) => !panel || !(pageSettings as readonly string[]).includes(f.key))
  const groups = [
    ['page', 'Page'],
    ['shape', 'Shape'],
    ['axes', 'Frame, ticks and grid'],
    ['style', 'Type, lines and legend'],
  ] as const
  return (
    <Surface>
      <details open={!!chart.publication}>
        <summary>{panel ? 'Shape and style of this panel' : 'Publication figure'}</summary>
        <div className="gk-row">
          {pairs && (
            <Button
              disabled={isCrossPlot(p) || (chart.kind === 'xy' && (chart.options.xScale === 'time' || chart.series.some((v) => v.axis)))}
              action={() => set(crossPlot(p), chart.kind === 'xy' && target === 'line' ? ({ options: { ...chart.options, view: 'scatter', maxGap: undefined, stacked: undefined } } as Partial<F>) : {})}
            >
              1:1 cross plot
            </Button>
          )}
          {!panel && (
            <Button disabled={preset === 'journal'} action={() => set({ ...p, preset: 'journal' })}>
              Journal style
            </Button>
          )}
          <Button disabled={!chart.publication} action={() => set({})}>
            Clear
          </Button>
        </div>
        {groups.filter(([group]) => fields.some((f) => f.group === group && f.control !== 'lines')).map(([group, title]) => (
          <fieldset key={group} style={{ minWidth: 0, border: 0, padding: 0, margin: 0 }}>
            <legend>{title}</legend>
            <div className="gk-row">{fields.filter((f) => f.group === group).map(control)}</div>
          </fieldset>
        ))}
        {pairs && (
          <>
            {lines.map((l, i) => {
              const edit = (v: Partial<ReferenceLine>) => setLines(lines.map((old, j) => (j === i ? { ...old, ...v } : old)))
              return (
                <div className="gk-row" key={i}>
                  {number('Slope', l.slope, (slope) => edit({ slope: slope ?? 0 }))}
                  {number('Intercept', l.intercept, (intercept) => edit({ intercept }), { placeholder: '0' })}
                  <label>
                    Line label
                    <input maxLength={200} value={l.label ?? ''} onChange={(e) => edit({ label: e.target.value || undefined })} />
                  </label>
                  <label>
                    Line style
                    <select value={l.dash ?? '4 3'} onChange={(e) => edit({ dash: e.target.value })}>
                      <option value="">Solid</option>
                      <option value="4 3">Dashed</option>
                      <option value="1 2">Dotted</option>
                    </select>
                  </label>
                  <label>
                    Line colour
                    <input type="color" value={l.color ?? '#000000'} onChange={(e) => edit({ color: e.target.value })} />
                  </label>
                  <Button action={() => setLines(lines.filter((_, j) => j !== i))}>Remove line</Button>
                </div>
              )
            })}
            <Button disabled={lines.length >= 8} action={() => setLines([...lines, { slope: 1 }])}>
              Add a sloped line
            </Button>
          </>
        )}
      </details>
    </Surface>
  )
}

function MarkerFields({ value, edit, none }: { value: MarkerStyle; edit: (v: MarkerStyle) => void; none?: boolean }) {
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
function FitFields({ fit, edit, color, log }: { fit?: FitLayer; edit: (fit?: FitLayer) => void; color: string; log: boolean }) {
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

export function OpenChart({ onChange, onFigure, title = 'Open chart JSON' }: Pick<Editable, 'onChange'> & { onFigure?: (chart: Figure) => void; title?: string }) {
  const [error, setError] = useState('')
  return (
    <Surface>
      <label>
        {title}
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              if (file.size > 5_000_000) throw Error('Choose a JSON file up to 5 MB.')
              const raw = await file.text()
              if (onFigure) onFigure(openFigure(raw))
              else onChange(openXYChart(raw))
              setError('')
            } catch (err) {
              setError(String(err))
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
    </Surface>
  )
}

function Measurements({ chart, onChange, onFigure }: Editable & { onFigure: (chart: Figure) => void }) {
  const [target, choose] = useState('sheet')
  const [data, setData] = useState('')
  const [error, setError] = useState('')
  function apply() {
    try {
      onChange(target === 'sheet' ? categorySheet(chart, data) : pasteMeasurements(chart, data, Number(target)))
      setData('')
      setError('')
    } catch (err) {
      setError(String(err))
    }
  }
  return (
    <>
      <OpenChart onChange={onChange} onFigure={onFigure} />
      <div className="gk-row">
        <label>
          Paste from a spreadsheet
          <select value={target} onChange={(e) => choose(e.target.value)}>
            <option value="sheet">Replace with a category table</option>
            {chart.series.map((s, i) => (
              <option key={i} value={i}>
                Replace {s.name}
              </option>
            ))}
            <option value={chart.series.length}>Add an XY series</option>
          </select>
        </label>
      </div>
      <label>
        {target === 'sheet'
          ? 'Include headings, category names and numeric columns separated by tabs. Leave missing values blank.'
          : chart.options.categories
            ? 'Zero-based category index and value, without headings.'
            : chart.options.xScale === 'time' ? 'Dates such as 2024-03-05 or 2024-03-05 14:30 in UTC, and Y, without headings. A third column is the Y error.'
            : 'Columns X and Y, without headings. A third column is the Y error. Four columns are X, Y, X error and Y error.'}
        <textarea rows={5} value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <Button disabled={!data.trim()} action={apply}>
        Apply data
      </Button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}

function download(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Host owns the modal and persistence. SVG, PNG and host insertions all use the preview's artwork. */
export type { NamedChart } from './GridFields.js'
export function ChartEditor({
  initial,
  render = renderChartSvg,
  fileName = 'figure',
  palette,
  onApply,
  applyLabel = 'Apply chart',
  writePdf,
  pdfFonts,
  checkOptions,
  pngDpi = 600,
  charts,
  pages = printPages,
  toolbar,
}: {
  initial: Figure
  /** Host controls under the preview. They get the figure as edited so far. A change is previewed, checked and
   * undone by Reset chart, as one made with the built-in fields. */
  toolbar?: (figure: Figure, change: (next: Figure) => void) => ReactNode
  /** Writes the PDF in place of GraphKit, for a host with its own pages. */
  writePdf?: WritePdf
  /** TrueType fonts to embed in the PDF. Without them it names Helvetica, Times or Courier. */
  pdfFonts?: PdfFonts | (() => Promise<PdfFonts>)
  /** The journal's limits for the figure check. */
  checkOptions?: CheckOptions
  /** The resolution a PNG starts with. */
  pngDpi?: number
  /** Other charts of the document, which can become panels of a grid. */
  charts?: readonly NamedChart[]
  pages?: (figure: Figure) => FigurePage[]
  render?: (chart: Figure) => string
  palette?: readonly string[]
  fileName?: string
  onApply?: (chart: Figure, svg: string) => Promise<void> | void
  applyLabel?: string
}) {
  const [chart, setChart] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dpi, setDpi] = useState(pngDpi)
  const plot = useMemo(() => {
    if (chart.kind === 'xy' && !chart.series.length) return { error: 'Paste measurements or open a chart file.' }
    const empty = chart.kind === 'grid' ? chart.panels.findIndex(({ figure: f }) => f.kind === 'xy' && !f.series.length) : -1
    if (empty >= 0) return { error: `Panel ${empty + 1} has no measurements yet. Paste them under Data and chart files, or remove the panel.` }
    try {
      const spec = readFigure(chart)
      return { spec, svg: render(spec) }
    } catch (err) {
      return { error: String(err) }
    }
  }, [chart, render])
  async function run(fn: () => Promise<void> | void) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }
  const { spec, svg } = plot
  const printed = svg && /^<svg[^>]* data-width-mm="([\d.]+)" data-height-mm="([\d.]+)"/.exec(svg)

  return (
    <Surface>
      <fieldset disabled={busy} style={{ minWidth: 0, border: 0, padding: 0, margin: 0 }}>
        {svg && (
          <img
            alt={
              plainText(('description' in chart.options && chart.options.description) || chart.options.title || 'Chart preview')
            }
            src={svgDataUrl(svg)}
          />
        )}
        {printed && (
          <p>
            Prints at {printed[1]} × {printed[2]} mm
            {!writePdf && !pdfFonts && '. The PDF uses a standard font without embedding it, which some journals refuse.'}
          </p>
        )}
        {chart.kind === 'xy' && !chart.series.length ? <ChartPicker choose={setChart} widthsMm={checkOptions?.widthsMm} /> : plot.error && <p role="status">{plot.error}</p>}
        {spec && hasExampleData(spec) && <p role="status">This chart shows made-up data. Paste your own under Data and chart files.</p>}
        {toolbar?.(chart, setChart)}
        <div className="gk-row">
          {spec && svg && (
            <>
              <Button
                action={() =>
                  run(async () =>
                    download(
                      fileName + '.pdf',
                      writePdf
                        ? await writePdf(pages(spec))
                        : new Blob([(await svgToPdf(pages(spec).map((p) => p.svg), { fonts: typeof pdfFonts === 'function' ? await pdfFonts() : pdfFonts })) as BlobPart], { type: 'application/pdf' }),
                    ),
                  )
                }
              >
                PDF
              </Button>
              {onApply && <Button action={() => run(() => onApply(spec, svg))}>{applyLabel}</Button>}
              <Button
                action={() =>
                  download(
                    fileName + '.graph-kit.json',
                    new Blob([JSON.stringify({ renderer: 'graph-kit', source: spec }, null, 2)], {
                      type: 'application/json',
                    }),
                  )
                }
              >
                Chart JSON
              </Button>
              <Button action={() => download(fileName + '.svg', new Blob([sizedSvg(svg)], { type: 'image/svg+xml' }))}>
                SVG
              </Button>
              <Button
                action={() =>
                  run(async () =>
                    download(
                      fileName + '.png',
                      new Blob([new Uint8Array(await rasterizeSvg(svg, printed ? { dpi } : undefined))], { type: 'image/png' }),
                    ),
                  )
                }
              >
                PNG
              </Button>
              <Button
                action={() =>
                  download(
                    fileName + '.csv',
                    new Blob(
                      [
                        '\ufeff' +
                          (spec.kind === 'xy' || spec.kind === 'distribution' ? chartCsv(spec) : analysisCsv(spec)),
                      ],
                      { type: 'text/csv;charset=utf-8' },
                    ),
                  )
                }
              >
                CSV
              </Button>
            </>
          )}
          <Button
            action={() => {
              setChart(initial)
              setError('')
            }}
          >
            Reset chart
          </Button>
        </div>
        {printed && (
          <div className="gk-row">
            <Choice name="PNG resolution" value={String(dpi)} set={(v) => setDpi(Number(v))} choices={[...new Set([300, 600, 1000, pngDpi])].sort((a, b) => a - b).map((v) => [String(v), v + ' dpi'] as const)} />
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {spec && <FigureCheck figure={spec} options={checkOptions} />}
        {chart.source && <p>Source · {chart.source}</p>}
        <FigureFields figure={chart} change={setChart} palette={palette} charts={charts} open={initial.kind === 'xy' && !initial.series.length} />
        {chart.kind !== 'grid' && (chart.kind !== 'xy' || !!chart.series.length) && (
          <div className="gk-row">
            <Button action={() => setChart(panelGrid([chart], { columns: 2, ...(chart.publication?.preset ? {} : { publication: { preset: 'journal' } }) }))}>
              Put in a panel grid
            </Button>
          </div>
        )}
        {spec && <ChartTable chart={spec} />}
      </fieldset>
    </Surface>
  )
}

/** Every field of a figure, as the editor shows them. A panel of a grid leaves the settings of the page to the grid. */
export function FigureFields({ figure, change, palette, page, open, inset, charts }: {
  figure: Figure
  change: (figure: Figure) => void
  palette?: readonly string[]
  page?: Publication
  open?: boolean
  /** The figure is the inset of another. */
  inset?: boolean
  charts?: readonly NamedChart[]
}) {
  return (
    <>
      <details open={open || (page && figure.kind === 'xy' && !figure.series.length)}>
        <summary>Data and chart files</summary>
        {figure.kind === 'xy' ? (
          <>
            <Measurements chart={figure} onChange={change} onFigure={change} />
            {!page || !figure.series.length ? <PasteBoxes change={change} /> : null}
          </>
        ) : (
          <OpenChart onChange={change} onFigure={change} />
        )}
      </details>
      {figure.kind === 'xy' ? (
        <>
          <ChartStyleFields chart={figure} onChange={change} />
          <details>
            <summary>Series · {figure.series.length}</summary>
            <ChartSeriesFields chart={figure} onChange={change} palette={palette} />
          </details>
          {!inset && !!figure.series.length && <InsetFields chart={figure} change={change} palette={palette} />}
        </>
      ) : (
        <AnalysisFields figure={figure} change={change} palette={palette} charts={charts} />
      )}
      <PublicationFields chart={figure} onChange={change} page={page} />
    </>
  )
}

/** A small chart in a corner of another one. It starts as a copy, to be cut to a part of the axes. */
function InsetFields({ chart, change, palette }: { chart: XYChart; change: (chart: Figure) => void; palette?: readonly string[] }) {
  const { inset, ...options } = chart.options
  const set = (next?: Inset) => change({ ...chart, options: next ? { ...options, inset: next } : options })
  const patch = (p: Partial<Inset>) => set(Object.fromEntries(Object.entries({ ...inset!, ...p }).filter(([, v]) => v !== undefined)) as unknown as Inset)
  if (!inset) {
    const start = () => {
      const { title: _t, xLabel: _x, yLabel: _y, annotations: _a, shades: _s, ...own } = options
      const series = chart.series.map(({ fit: _f, labels: _l, agreement: _g, ...s }) => s)
      const { aspect: _p, legend: _l, panelLabel: _n, heightMm: _h, widthMm: _w, ...publication } = chart.publication ?? {}
      set({ chart: { kind: 'xy', version: 1, series, options: { ...own, legend: 'none' }, ...(Object.keys(publication).length ? { publication } : {}) } })
    }
    return <Button action={start}>Add an inset</Button>
  }
  const { xMin, xMax, yMin, yMax } = inset.chart.options
  const cut = [xMin, xMax, yMin, yMax].every((v) => v !== undefined)
  return (
    <details open>
      <summary>Inset</summary>
      <div className="gk-row">
        <Choice<NonNullable<Inset['corner']>> name="Corner" value={inset.corner} set={(corner) => patch({ corner })}
          choices={[['', 'Where there is room'], ...fitBoxes.map((v) => [v, v.replace('inside-', '').replace('-', ' ').replace(/^./, (c) => c.toUpperCase())] as const)]} />
        <Num name="Share of the width" value={inset.width} set={(width) => patch({ width })} placeholder="0.4" min={0.2} max={0.7} step={0.05} />
        <Num name="Share of the height" value={inset.height} set={(height) => patch({ height })} placeholder="0.4" min={0.2} max={0.7} step={0.05} />
        <Check name="Outline its part of the plot" value={inset.outline} disabled={!cut} title="Needs all four limits of the inset" set={(outline) => patch({ outline })} />
        <Button action={() => set()}>Remove inset</Button>
      </div>
      <details>
        <summary>Chart in the inset</summary>
        <FigureFields inset figure={inset.chart} palette={palette} page={chart.publication ?? {}} change={(next) => {
          if (next.kind !== 'xy') return
          const o = next.options, whole = [o.xMin, o.xMax, o.yMin, o.yMax].every((v) => v !== undefined)
          patch({ chart: next, ...(whole ? {} : { outline: undefined }) })
        }} />
      </details>
    </details>
  )
}

/** Edit presentation separately from observations, ranges, counts and weights. */
export function AnalysisFields({ figure: f, change, palette, charts }: { figure: Exclude<Figure, XYChart>; change: (v: Figure) => void; palette?: readonly string[]; charts?: readonly NamedChart[] }) {
  const input = (name: string, value: string | undefined, edit: (v: string) => void) => (
    <label>
      {name}
      <input maxLength={200} value={value ?? ''} onChange={(e) => edit(e.currentTarget.value)} />
    </label>
  )
  return (
    <>
      {input('Figure title', f.options.title, (title) => change({ ...f, options: { ...f.options, title } } as Figure))}
      {f.kind !== 'distribution' &&
        input('Accessible description', f.options.description, (description) =>
          change({ ...f, options: { ...f.options, description } }),
        )}
      {f.kind === 'grid' && (
        <GridFields
          grid={f}
          change={change}
          charts={charts}
          open={(add) => <OpenChart title="Add a panel from chart JSON" onChange={add} onFigure={(v) => add(v as PlainFigure)} />}
          fields={(figure, edit) => <FigureFields page={f.publication ?? {}} figure={figure} change={(v) => edit(v as PlainFigure)} palette={palette} />}
        />
      )}
      {'unit' in f && input('Units', f.unit, (unit) => change({ ...f, unit }))}
      {f.kind === 'panels' && (
        <>
          {input('Horizontal axis', f.xLabel, (xLabel) => change({ ...f, xLabel }))}
          <div className="gk-row">
            {(['grid', 'verticalGrid', 'zeroBaseline', 'legend'] as const).map((key) => (
              <label key={key}>
                <span>
                  <input
                    type="checkbox"
                    checked={f[key] ?? (key === 'grid' || key === 'legend')}
                    onChange={(e) => change({ ...f, [key]: e.currentTarget.checked })}
                  />
                  {
                    {
                      grid: ' Grid',
                      verticalGrid: ' Vertical grid',
                      zeroBaseline: ' Include zero on automatic axes',
                      legend: ' Series legend',
                    }[key]
                  }
                </span>
              </label>
            ))}
          </div>
          {f.panels.map((p, i) => {
            const patch = (value: Partial<Panel>) =>
              change({ ...f, panels: f.panels.map((v, j) => (i === j ? { ...v, ...value } : v)) })
            const guides = p.references ?? []
            return (
              <details key={i}>
                <summary>
                  Panel {i + 1} · {p.label}
                </summary>
                {input('Panel label', p.label, (label) => patch({ label }))}
                {input('Panel units', p.unit, (unit) => patch({ unit }))}
                {p.series.map((s, k) => {
                  const update = (value: Partial<Panel['series'][number]>) =>
                    patch({ series: p.series.map((z, l) => (k === l ? { ...z, ...value } : z)) })
                  return (
                    <div className="gk-row" key={k}>
                      {input('Series name', s.name, (name) => update({ name }))}
                      {p.series.length > 1 && (
                        <label>
                          <span>
                            <input
                              type="checkbox"
                              aria-label={'Show ' + s.name}
                              disabled={!s.hidden && !p.series.some((other, j) => j !== k && !other.hidden)}
                              checked={!s.hidden}
                              onChange={(e) => update({ hidden: !e.currentTarget.checked })}
                            />{' '}
                            Show in chart
                          </span>
                        </label>
                      )}
                      <label>
                        Line colour
                        <input
                          type="color"
                          value={s.color}
                          onChange={(e) => update({ color: e.currentTarget.value })}
                        />
                      </label>
                      <label>
                        Marks
                        <select
                          value={s.marksOnly ? 'points' : s.dashed ? 'dashed' : 'line'}
                          onChange={(e) =>
                            update({
                              marksOnly: e.currentTarget.value === 'points',
                              dashed: e.currentTarget.value === 'dashed',
                            })
                          }
                        >
                          <option value="line">Line</option>
                          <option value="dashed">Dashed line</option>
                          <option value="points">Points</option>
                        </select>
                      </label>
                      <MarkerFields value={s} edit={update} />
                      {(
                        [
                          ['area', 'Fill under the line'],
                          ['ends', 'Mark the start and end'],
                          ['grades', 'Grade bars'],
                        ] as const
                      ).map(([option, name]) => (
                        <label key={option}>
                          <input
                            type="checkbox"
                            checked={s[option] === true}
                            onChange={(e) => update({ [option]: e.currentTarget.checked })}
                          />{' '}
                          {name}
                        </label>
                      ))}
                      {s.band && input('Range label', s.band, (band) => update({ band }))}
                    </div>
                  )
                })}
                {guides.map((g, k) => {
                  const update = (value: Partial<typeof g>) =>
                    patch({ references: guides.map((v, j) => (j === k ? { ...v, ...value } : v)) })
                  return (
                    <div className="gk-row" key={k}>
                      {input('Reference label', g.label, (label) => update({ label }))}
                      <label>
                        Reference value
                        <input
                          type="number"
                          step="any"
                          value={Number.isFinite(g.value) ? g.value : ''}
                          onChange={(e) => update({ value: e.currentTarget.valueAsNumber })}
                        />
                      </label>
                      <label>
                        Reference colour
                        <input
                          type="color"
                          value={g.color ?? '#b45309'}
                          onChange={(e) => update({ color: e.currentTarget.value })}
                        />
                      </label>
                      <label>
                        <span>
                          <input
                            type="checkbox"
                            checked={!!g.extendScale}
                            onChange={(e) => update({ extendScale: e.currentTarget.checked })}
                          />{' '}
                          Extend auto scale
                        </span>
                      </label>
                      <label>
                        <span>
                          <input
                            type="checkbox"
                            checked={g.dashed !== false}
                            onChange={(e) => update({ dashed: e.currentTarget.checked })}
                          />{' '}
                          Dashed
                        </span>
                      </label>
                      <Button action={() => patch({ references: guides.filter((_, j) => j !== k) })}>
                        Remove reference
                      </Button>
                    </div>
                  )
                })}
                <Button
                  disabled={guides.length >= 16}
                  action={() =>
                    patch({
                      references: [...guides, { label: 'Reference', value: p.domain?.[0] ?? 0, extendScale: true }],
                    })
                  }
                >
                  Add reference line
                </Button>
              </details>
            )
          })}
        </>
      )}
      {f.kind === 'radar' &&
        f.axes.map((a, i) => (
          <div key={i}>
            {input('Axis ' + (i + 1), a.label, (label) =>
              change({ ...f, axes: f.axes.map((v, j) => (i === j ? { ...v, label } : v)) }),
            )}
          </div>
        ))}
      {f.kind === 'matrix' && (
        <details>
          <summary>Column labels</summary>
          {f.columns.map((s, i) => (
            <div key={i}>
              {input('Column ' + (i + 1), s, (label) =>
                change({ ...f, columns: f.columns.map((v, j) => (i === j ? label : v)) }),
              )}
            </div>
          ))}
        </details>
      )}
      {f.kind === 'box' && <BoxFields figure={f} change={change} />}
      {f.kind === 'box' && (
        <details>
          <summary>Group labels</summary>
          {f.boxes.map((b, i) => (
            <div key={i}>
              {input('Group ' + (i + 1) + (b.group ? ', ' + b.group : ''), b.label, (label) =>
                change({ ...f, boxes: f.boxes.map((v, j) => (i === j || (b.group !== undefined && v.label === b.label) ? { ...v, label } : v)) }),
              )}
            </div>
          ))}
        </details>
      )}
      {f.kind === 'histogram' && (
        <label>
          Bar colour
          <input
            type="color"
            value={f.bins[0]?.color}
            onChange={(e) => {
              const color = e.currentTarget.value
              change({ ...f, bins: f.bins.map((b) => ({ ...b, color })) })
            }}
          />
        </label>
      )}
    </>
  )
}
