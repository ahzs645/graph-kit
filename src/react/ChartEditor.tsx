import { useMemo, useState, type ReactNode } from 'react'
import { categorySheet, chartTable, openXYChart, pasteMeasurements } from '../editor.js'
import {
  chartCsv,
  moveSeries,
  readXYChart,
  renderChartSvg,
  reportDashes,
  seriesStyle,
  svgDataUrl,
  type ReportChart,
  type XYChart,
  type XYSeries,
} from '../report.js'
import { rasterizeSvg } from '../report-browser.js'

type Editable = { chart: XYChart; onChange: (chart: XYChart) => void }
const styles = `
.gk-editor{font:inherit;font-size:14px;line-height:1.45;text-align:left;min-width:0;color:inherit}
.gk-editor *{box-sizing:border-box}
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

export function ChartTable({ chart }: { chart: ReportChart }) {
  const [page, setPage] = useState(0)
  const { headers, rows } = useMemo(() => chartTable(chart), [chart])
  if (!rows.length) return null
  const start = Math.min(page, Math.floor((rows.length - 1) / 50)) * 50
  return (
    <Surface>
      <details>
        <summary>Data table · {rows.length} readings</summary>
        <div style={{ overflow: 'auto', maxHeight: '22rem' }}>
          <table>
            <caption>{chart.options.title || 'Visible series'} · original values</caption>
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={i} scope="col">
                    {h}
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
                        {c}
                      </th>
                    ) : (
                      <td key={j}>{c}</td>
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
    onChange({ ...chart, options })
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
              change({ view, horizontal: undefined, stacked: undefined, dataLabels: undefined, maxGap: undefined })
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
      <details>
        <summary>Axes, intervals and reference lines</summary>
        {!o.categories && (
          <div className="gk-row">
            {numeric('xMin', 'X minimum')}
            {numeric('xMax', 'X maximum')}
            {!o.xTicks && numeric('xStep', 'X interval', 0)}
          </div>
        )}
        <div className="gk-row">
          {numeric('yMin', 'Y minimum')}
          {numeric('yMax', 'Y maximum')}
          {!o.yTicks && numeric('yStep', 'Y interval', 0)}
        </div>
        {o.view === 'line' && <div className="gk-row">{numeric('maxGap', 'Break line for X gaps above', 0)}</div>}
        {(['xTicks', 'yTicks'] as const).map((key, i) => {
          const entries = o[key] ?? []
          if (i ? o.yStep : o.categories || o.xStep) return null
          const axis = i ? 'Y' : 'X'
          return (
            <details key={key}>
              <summary>{axis} tick labels</summary>
              {entries.map((t, j) => (
                <div className="gk-row" key={j}>
                  <label>
                    Position
                    <input
                      type="number"
                      value={t.value}
                      step="any"
                      onChange={(e) =>
                        change({
                          [key]: entries.map((p, k) => (j === k ? { ...p, value: Number(e.target.value) } : p)),
                        })
                      }
                    />
                  </label>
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
                action={() => change({ [key]: [...entries, { value: (entries.at(-1)?.value ?? -1) + 1, label: '' }] })}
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
                      j === i ? { ...v, axis: e.target.value as 'x' | 'y' } : v,
                    ),
                  })
                }
              >
                <option value="y">Y</option>
                <option value="x">X</option>
              </select>
            </label>
            <label>
              Position
              <input
                type="number"
                step="any"
                value={a.value}
                onChange={(e) =>
                  change({
                    annotations: o.annotations?.map((v, j) => (j === i ? { ...v, value: Number(e.target.value) } : v)),
                  })
                }
              />
            </label>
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

export function ChartSeriesFields({ chart, onChange, palette }: Editable & { palette?: readonly string[] }) {
  const set = (series: XYSeries[]) => onChange({ ...chart, series })
  const style = (s: XYSeries, i: number) => seriesStyle({ ...s, color: s.color ?? palette?.[i % palette.length] }, i)
  return (
    <Surface>
      {!chart.series.length && <p>Paste a series in Data to get started.</p>}
      {chart.series.map((s, i) => {
        const patch = (p: Partial<XYSeries>) => set(chart.series.map((v, j) => (j === i ? { ...v, ...p } : v)))
        const move = (to: number) =>
          set(
            moveSeries(
              chart.series.map((v, j) => ({ ...v, ...style(v, j) })),
              i,
              to,
            ),
          )
        return (
          <div className="gk-row" key={i}>
            <label>
              Series {i + 1}
              <input maxLength={200} value={s.name} onChange={(e) => patch({ name: e.target.value })} />
            </label>
            <label>
              Colour
              <input type="color" value={style(s, i).color} onChange={(e) => patch({ color: e.target.value })} />
            </label>
            {chart.options.view === 'line' && (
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
            <Button action={() => patch({ color: undefined, dash: undefined })}>Default</Button>
            <Button action={() => patch({ hidden: s.hidden ? undefined : true })}>{s.hidden ? 'Show' : 'Hide'}</Button>
            <Button disabled={i === 0} action={() => move(i - 1)}>
              Move up
            </Button>
            <Button disabled={i === chart.series.length - 1} action={() => move(i + 1)}>
              Move down
            </Button>
            <Button action={() => set(chart.series.filter((_, j) => j !== i))}>Remove</Button>
          </div>
        )
      })}
    </Surface>
  )
}

export function OpenChart({ onChange }: Pick<Editable, 'onChange'>) {
  const [error, setError] = useState('')
  return (
    <Surface>
      <label>
        Open chart JSON
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              if (file.size > 5_000_000) throw Error('Choose a JSON file up to 5 MB.')
              onChange(openXYChart(await file.text()))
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

function Measurements({ chart, onChange }: Editable) {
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
      <OpenChart onChange={onChange} />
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
            : 'Two columns, X and Y, without headings.'}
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
export function ChartEditor({
  initial,
  render = renderChartSvg,
  fileName = 'figure',
  palette,
  onApply,
  applyLabel = 'Apply chart',
}: {
  initial: XYChart
  render?: (chart: XYChart) => string
  palette?: readonly string[]
  fileName?: string
  onApply?: (chart: XYChart, svg: string) => Promise<void> | void
  applyLabel?: string
}) {
  const [chart, setChart] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const plot = useMemo(() => {
    if (!chart.series.length) return { error: 'Paste measurements or open a chart file.' }
    try {
      const spec = readXYChart(chart)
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
  const edit = { chart, onChange: setChart }
  return (
    <Surface>
      <fieldset disabled={busy} style={{ minWidth: 0, border: 0, padding: 0, margin: 0 }}>
        {svg && <img alt={chart.options.description || chart.options.title || 'Chart preview'} src={svgDataUrl(svg)} />}
        {plot.error && <p role="status">{plot.error}</p>}
        <div className="gk-row">
          {spec && svg && (
            <>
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
              <Button action={() => download(fileName + '.svg', new Blob([svg], { type: 'image/svg+xml' }))}>
                SVG
              </Button>
              <Button
                action={() =>
                  run(async () =>
                    download(
                      fileName + '.png',
                      new Blob([new Uint8Array(await rasterizeSvg(svg))], { type: 'image/png' }),
                    ),
                  )
                }
              >
                PNG
              </Button>
              <Button
                action={() =>
                  download(fileName + '.csv', new Blob(['\ufeff' + chartCsv(spec)], { type: 'text/csv;charset=utf-8' }))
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
        {error && <p role="alert">{error}</p>}
        {chart.source && <p>Source · {chart.source}</p>}
        <details open={!initial.series.length}>
          <summary>Data and chart files</summary>
          <Measurements {...edit} />
        </details>
        <ChartStyleFields {...edit} />
        <details>
          <summary>Series · {chart.series.length}</summary>
          <ChartSeriesFields {...edit} palette={palette} />
        </details>
        {spec && <ChartTable chart={spec} />}
      </fieldset>
    </Surface>
  )
}
