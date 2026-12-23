import { useState, type ReactNode } from 'react'
import { gridLimits, panelGrid, type Grid, type GridPanel, type PlainFigure } from '../analysis.js'
import { plainText } from '../rich-text.js'
import { blankChart } from '../editor.js'
import type { Figure } from '../report.js'

/** A short name for a panel in lists. */
export function panelName({ title, figure }: GridPanel, i: number) {
  const { options } = figure
  const own = title || options.title || ('yLabel' in options && options.yLabel) || ('unit' in figure && figure.unit) || figure.kind
  return `Panel ${i + 1} · ${plainText(String(own))}`
}

/** A chart the host can add as a panel. */
export interface NamedChart {
  name: string
  figure: Figure
}

/** The arrangement of a panel grid, and the fields of one panel at a time. The host of this component supplies those. */
export function GridFields({ grid, change, open, fields, charts = [] }: {
  grid: Grid
  change: (grid: Grid) => void
  /** A control that opens a chart file and hands over its figure. */
  open: (add: (figure: PlainFigure) => void) => ReactNode
  fields: (figure: PlainFigure, change: (figure: PlainFigure) => void) => ReactNode
  charts?: readonly NamedChart[]
}) {
  const [chosen, choose] = useState(0)
  const { panels } = grid
  const at = Math.min(chosen, panels.length - 1)
  const full = panels.length >= gridLimits.panels
  const set = (patch: Partial<Grid>) =>
    change(Object.fromEntries(Object.entries({ ...grid, ...patch }).filter(([, v]) => v !== undefined)) as Grid)
  const edit = (i: number, patch: Partial<GridPanel>) =>
    set({ panels: panels.map((v, j) => (i === j ? (Object.fromEntries(Object.entries({ ...v, ...patch }).filter(([, u]) => u !== undefined)) as GridPanel) : v)) })
  const move = (to: number) => {
    const next = [...panels]
    next.splice(to, 0, ...next.splice(at, 1))
    set({ panels: next })
    choose(to)
  }
  const add = (figure: PlainFigure) => {
    set({ panels: [...panels, { figure }] })
    choose(panels.length)
  }
  // A grid cannot hold a grid, so its panels are added one by one.
  const fits = charts.filter(({ figure: f }) => panels.length + (f.kind === 'grid' ? f.panels.length : 1) <= gridLimits.panels)
  const addChart = ({ figure }: NamedChart) => {
    const own = figure.kind === 'grid' ? figure.panels.map(({ span: _, ...p }) => p) : panelGrid([figure]).panels
    set({ panels: [...panels, ...own] })
    choose(panels.length)
  }
  const button = (name: string, action: () => void, disabled = false) => (
    <button type="button" disabled={disabled} onClick={action}>
      {name}
    </button>
  )
  const panel = panels[at]
  return (
    <>
      <div className="gk-row">
        <label>
          Columns
          <input type="number" min={1} max={gridLimits.columns} value={grid.columns}
            onChange={(e) => {
              const columns = Math.max(1, Math.min(gridLimits.columns, Math.round(Number(e.target.value)) || 1))
              set({
                columns, widths: Array.isArray(grid.widths) ? undefined : grid.widths,
                panels: panels.map(({ span, ...p }) => (span && Math.min(span, columns) > 1 ? { ...p, span: Math.min(span, columns) } : p)),
              })
            }} />
        </label>
        <label>
          Column widths
          <select value={grid.widths === 'match' ? 'match' : grid.widths ? 'list' : ''}
            onChange={(e) => set({ widths: e.target.value === 'match' ? 'match' : e.target.value === 'list' ? Array.from({ length: grid.columns }, () => 1) : undefined })}>
            <option value="">Equal</option>
            <option value="match">Same height in the first row</option>
            <option value="list">In proportion</option>
          </select>
        </label>
        {Array.isArray(grid.widths) && (grid.widths as number[]).map((w, i) => (
          <label key={i}>
            Width {i + 1}
            <input type="number" min={0.1} step={0.1} value={w}
              onChange={(e) => set({ widths: (grid.widths as number[]).map((v, j) => (i === j ? Number(e.target.value) : v)) })} />
          </label>
        ))}
        <label>
          Space between (mm)
          <input type="number" min={0} max={30} step={0.5} placeholder="3" value={grid.gapMm ?? ''}
            onChange={(e) => set({ gapMm: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </label>
        <label>
          Legend
          <select value={grid.legend ?? 'each'} onChange={(e) => set({ legend: e.target.value === 'each' ? undefined : (e.target.value as Grid['legend']) })}>
            <option value="each">In each panel</option>
            <option value="top">One, above</option>
            <option value="bottom">One, below</option>
            <option value="right">One, on the right</option>
          </select>
        </label>
      </div>
      <div className="gk-row">
        {(['shareX', 'shareY'] as const).map((key) => (
          <label key={key}>
            <span>
              <input type="checkbox" checked={!!grid[key]} onChange={(e) => set({ [key]: e.target.checked || undefined })} />{' '}
              {key === 'shareX' ? 'One X axis for each column' : 'One Y axis for each row'}
            </span>
          </label>
        ))}
      </div>
      <fieldset style={{ minWidth: 0, border: 0, padding: 0, margin: 0 }}>
        <legend>Panels</legend>
        <div className="gk-row">
          <label>
            Panel to edit
            <select value={at} onChange={(e) => choose(Number(e.target.value))}>
              {panels.map((p, i) => (
                <option key={i} value={i}>
                  {panelName(p, i)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Panel heading
            <input maxLength={200} value={panel.title ?? ''} onChange={(e) => edit(at, { title: e.target.value || undefined })} />
          </label>
          {grid.columns > 1 && (
            <label>
              Columns wide
              <input type="number" min={1} max={grid.columns} value={panel.span ?? 1}
                onChange={(e) => edit(at, { span: Number(e.target.value) > 1 ? Math.min(grid.columns, Math.round(Number(e.target.value))) : undefined })} />
            </label>
          )}
        </div>
        <div className="gk-row">
          {button('Move panel earlier', () => move(at - 1), at === 0)}
          {button('Move panel later', () => move(at + 1), at === panels.length - 1)}
          {button('Copy panel', () => add(structuredClone(panel.figure)), full)}
          {button('Add an XY panel', () => add({ ...blankChart(), options: { view: 'scatter', legend: 'bottom', width: 900, height: 600 } }), full)}
          {button('Remove panel', () => set({ panels: panels.filter((_, i) => i !== at) }), panels.length === 1)}
        </div>
        {!full && open(add)}
        {!!fits.length && (
          <label>
            Add another chart as a panel
            <select value="" onChange={(e) => { const chart = fits[Number(e.target.value)]; if (e.target.value && chart) addChart(chart) }}>
              <option value="">Choose a chart</option>
              {fits.map((c, i) => (
                <option key={i} value={i}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div key={at} style={{ borderLeft: '3px solid color-mix(in srgb,currentColor 25%,transparent)', paddingLeft: '.7rem', marginTop: '.8rem' }}>
          {fields(panel.figure, (figure) => edit(at, { figure }))}
        </div>
      </fieldset>
    </>
  )
}
