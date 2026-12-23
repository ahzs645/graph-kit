/** The arrangement of a panel grid and the list of its panels. */
import { useState, type ReactNode } from 'react'
import { gridLimits, panelGrid, type Grid, type GridPanel, type PlainFigure } from '../analysis.js'
import { plainText } from '../rich-text.js'
import { blankChart } from '../editor.js'
import { splitChart, type Figure, type XYChart } from '../report.js'
import { Button, Fields, Items, Row, Section } from './editor/surface.js'
import { drop } from './editor/types.js'
import { Check, Choice, Num, Text } from './fields.js'

/** A short name for a panel in lists. */
export function panelName({ title, figure }: GridPanel, i: number) {
  const { options } = figure
  const own = title || options.title || ('yLabel' in options && options.yLabel) || ('unit' in figure && figure.unit) || (figure.kind === 'xy' ? 'No title' : figure.kind)
  return `Panel ${i + 1} · ${plainText(String(own))}`
}

/** A split that cannot be made counts as too many. */
const splitCount = (chart: XYChart) => {
  try {
    return splitChart(chart).grid.panels.length
  } catch {
    return Infinity
  }
}

/** A chart the host can add as a panel. */
export interface NamedChart {
  name: string
  figure: Figure
}

/** The arrangement of a panel grid, and its panels with one chosen at a time. The host of this component supplies the
 * fields of the chosen panel, or edits it elsewhere. */
export function GridFields({ grid, change, open, fields, charts = [], chosen, onChoose, onAdd }: {
  grid: Grid
  change: (grid: Grid) => void
  /** A control that opens a chart file and hands over its figure. */
  open: (add: (figure: PlainFigure) => void) => ReactNode
  fields: (figure: PlainFigure, change: (figure: PlainFigure) => void, at: number) => ReactNode
  charts?: readonly NamedChart[]
  /** Given with onChoose where the host keeps the choice of the panel. */
  chosen?: number
  onChoose?: (at: number) => void
  /** Called with the place of a panel that is new and empty. */
  onAdd?: (at: number) => void
}) {
  const [own, setOwn] = useState(0)
  const choose = onChoose ?? setOwn
  const { panels } = grid
  const at = Math.min(chosen ?? own, panels.length - 1)
  const full = panels.length >= gridLimits.panels
  const set = (patch: Partial<Grid>) => change(drop({ ...grid, ...patch }))
  const edit = (i: number, patch: Partial<GridPanel>) => set({ panels: panels.map((v, j) => (i === j ? drop({ ...v, ...patch }) : v)) })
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
  const fits = charts.filter(({ figure: f }) => panels.length + (f.kind === 'grid' ? f.panels.length : f.kind === 'xy' && f.options.split ? splitCount(f) : 1) <= gridLimits.panels)
  const addChart = ({ figure }: NamedChart) => {
    const whole = figure.kind === 'xy' && figure.options.split ? splitChart(figure).grid : figure
    const own = whole.kind === 'grid' ? whole.panels.map(({ span: _, ...p }) => p) : panelGrid([whole]).panels
    set({ panels: [...panels, ...own] })
    choose(panels.length)
  }
  return (
    <>
      <Section name="Panel to edit">
        <Items name="Panels" list="gridPanel" chosen={at} onChoose={choose} items={panels.map((p, i) => ({ name: panelName(p, i) }))}>
          {(i) => {
            const panel = panels[i]
            return (
              <>
                <Row>
                  <Button label="Move panel earlier" disabled={i === 0} action={() => move(i - 1)}>Move earlier</Button>
                  <Button label="Move panel later" disabled={i === panels.length - 1} action={() => move(i + 1)}>Move later</Button>
                  <Button label="Copy panel" disabled={full} action={() => add(structuredClone(panel.figure))}>Copy</Button>
                  <Button label="Remove panel" kind="danger apart" disabled={panels.length === 1} action={() => set({ panels: panels.filter((_, j) => j !== i) })}>Remove</Button>
                </Row>
                <Fields key={i}>
                  <Text name="Panel heading" value={panel.title} set={(title) => edit(i, { title })} />
                  {grid.columns > 1 && (
                    <Num name="Columns wide" value={panel.span ?? 1} min={1} max={grid.columns} set={(n = 0) => edit(i, { span: n > 1 ? Math.min(grid.columns, Math.round(n)) : undefined })} />
                  )}
                </Fields>
                {fields(panel.figure, (figure) => edit(i, { figure }), i)}
              </>
            )
          }}
        </Items>
      </Section>
      <Section name="Add a panel" note={full ? `A grid holds up to ${gridLimits.panels} panels.` : undefined}>
        <Row>
          <Button disabled={full} action={() => { add({ ...blankChart(), options: { view: 'scatter', legend: 'bottom', width: 900, height: 600 } }); onAdd?.(panels.length) }}>Add an XY panel</Button>
        </Row>
        {!!fits.length && (
          <Choice name="Add another chart as a panel" value="" set={(v) => { const chart = v && fits[Number(v)]; if (chart) addChart(chart) }}
            choices={[['', 'Choose a chart'], ...fits.map((c, i) => [String(i), c.name] as const)]} />
        )}
        {!full && open(add)}
      </Section>
      <Section name="Arrangement">
        <Fields>
          <Num name="Columns" value={grid.columns} min={1} max={gridLimits.columns} set={(n = 0) => {
            const columns = Math.max(1, Math.min(gridLimits.columns, Math.round(n) || 1))
            set({
              columns, widths: Array.isArray(grid.widths) ? undefined : grid.widths,
              panels: panels.map(({ span, ...p }) => (span && Math.min(span, columns) > 1 ? { ...p, span: Math.min(span, columns) } : p)),
            })
          }} />
          <Num name="Space between (mm)" value={grid.gapMm} min={0} max={30} step={0.5} placeholder="3" set={(gapMm) => set({ gapMm })} />
          <Choice<'match' | 'list'> name="Column widths" value={grid.widths === 'match' ? 'match' : grid.widths ? 'list' : ''} choices={[['', 'Equal'], ['match', 'Same height in the first row'], ['list', 'In proportion']]}
            set={(v) => set({ widths: v === 'match' ? 'match' : v === 'list' ? Array.from({ length: grid.columns }, () => 1) : undefined })} />
          <Choice<'each' | NonNullable<Grid['legend']>> name="Legend" value={grid.legend ?? 'each'} set={(v) => set({ legend: v === 'each' ? undefined : v })}
            choices={[['each', 'In each panel'], ['auto', 'One, below, when it tells series apart'], ['top', 'One, above'], ['bottom', 'One, below'], ['right', 'One, on the right']]} />
          {Array.isArray(grid.widths) && (grid.widths as number[]).map((w, i) => (
            <Num key={i} name={`Width ${i + 1}`} min={0.1} step={0.1} value={w} set={(n = 0) => set({ widths: (grid.widths as number[]).map((v, j) => (i === j ? n : v)) })} />
          ))}
          <Check name="One X axis for each column" value={!!grid.shareX} set={(shareX) => set({ shareX })} />
          {grid.shareX && <Check name="Same X range in all panels" value={grid.shareX === 'all'} set={(all) => set({ shareX: all ? 'all' : true })} />}
          <Check name="One Y axis for each row" value={!!grid.shareY} set={(shareY) => set({ shareY })} />
          {grid.shareY && <Check name="Same Y range in all panels" value={grid.shareY === 'all'} set={(all) => set({ shareY: all ? 'all' : true })} />}
          <Choice<'each' | 'outer'> name="Axis titles" value={grid.axisTitles ?? 'each'} set={(v) => set({ axisTitles: v === 'outer' ? 'outer' : undefined })} choices={[['each', 'On the outer panels'], ['outer', 'Once for the figure']]} />
        </Fields>
      </Section>
    </>
  )
}
