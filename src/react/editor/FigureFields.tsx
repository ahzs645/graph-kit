/** Every field of a figure of any kind. */
import {
  fitBoxes, type Figure, type Inset, type Panel, type PlainFigure, type Publication, type XYChart,
} from '../../report.js'
import { BoxFields, PasteBoxes } from '../BoxFields.js'
import { Check, Choice, Num } from '../fields.js'
import { GridFields, type NamedChart } from '../GridFields.js'
import { ChartSeriesFields, MarkerFields } from './ChartSeriesFields.js'
import { ChartStyleFields } from './ChartStyleFields.js'
import { Measurements, OpenChart } from './DataFields.js'
import { PublicationFields } from './PublicationFields.js'
import { Button } from './surface.js'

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
