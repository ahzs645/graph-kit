/** The settings of a figure, dealt out over the parts that suit its kind. */
import type { ReactNode } from 'react'
import { reportColors, type Matrix, type Figure, type PlainFigure, type Publication, type XYChart } from '../../report.js'
import { BoxAxes, BoxGroups, PasteBoxes } from '../BoxFields.js'
import { Check, Colour, HatchField, Num, Text } from '../fields.js'
import { GridFields, type NamedChart } from '../GridFields.js'
import { ScaleOfColours } from '../LayerFields.js'
import { CountFields, SplitFields } from './SplitFields.js'
import { ChartSeriesFields } from './ChartSeriesFields.js'
import { AxesFields, GridField, labelHint, LegendField, LineFields, RangeFields, SizeFields, TitleFields, ViewFields } from './ChartStyleFields.js'
import { ChartTable } from './ChartTable.js'
import { Measurements, OpenChart } from './DataFields.js'
import { InsetFields } from './InsetFields.js'
import { PanelsAxes, PanelsFields, PanelsLegend } from './PanelsFields.js'
import { hasPublicationControls, LookFields, PublicationControls, publicationParts, SlopedLines } from './PublicationFields.js'
import { Button, Fields, Row, Section } from './surface.js'
import type { Part } from './Tabs.js'
import { drop } from './types.js'

export interface PartsOf {
  figure: Figure
  change: (figure: Figure) => void
  palette?: readonly string[]
  page?: Publication
  inset?: boolean
  charts?: readonly NamedChart[]
  /** Shows the settings of a panel of the grid, or of the inset. */
  open?: (inside: 'inset' | number, part?: string) => void
  /** The panel that is chosen in the list of panels. */
  panel?: number
  choosePanel?: (at: number) => void
  /** Joins the chart with others on one page. */
  wrap?: () => void
  /** Whole looks to choose from, at the start of the style. */
  looks?: ReactNode
  /** The figure whose readings are listed, once it is valid. */
  readings?: Figure
}
/** What the cells of a matrix show. */
function CellFields({ figure: f, change }: { figure: Matrix; change: (figure: Figure) => void }) {
  const set = (patch: Partial<Matrix>) => change(drop({ ...f, ...patch }))
  const own = f.colorScale
  return (
    <Section name="Colours and numbers of the cells" note={own ? undefined : 'For correlations, choose a two-sided scale. Its light middle is 0 and its ends are −1 and 1.'}>
      <Row>
        <Button disabled={!!own && own.palette === 'rdbu' && own.center === 0 && own.min === -1 && own.max === 1} action={() => set({ colorScale: { palette: 'rdbu', reverse: true, center: 0, min: -1, max: 1 } })}>Scale for correlations</Button>
        {own ? <Button kind="danger apart" action={() => set({ colorScale: undefined })}>One colour, light to dark</Button> : <Button action={() => set({ colorScale: { palette: 'viridis' } })}>Choose a palette</Button>}
      </Row>
      {own && <ScaleOfColours value={own} set={(colorScale) => set({ colorScale: colorScale ?? {} })} placeholder={f.unit} />}
      <Fields>
        <Check name="Print the number in each cell" value={f.showValues !== false} set={(v) => set({ showValues: v ? undefined : false })} />
        {f.showValues !== false && <Num name="Decimals" value={f.decimals} min={0} max={6} step={1} set={(decimals) => set({ decimals })} />}
      </Fields>
    </Section>
  )
}
const sourceOf = (figure: Figure) => ('source' in figure && figure.source ? <p className="gk-note">Source · {String(figure.source)}</p> : null)

/** The fields that only some kinds have, under the part each belongs to. */
export function kindFields({ figure: f, change, charts, open, panel, choosePanel }: PartsOf & { figure: Exclude<Figure, XYChart> }, panelFields: (figure: PlainFigure, change: (figure: PlainFigure) => void, at: number) => ReactNode): Partial<Record<'data' | 'main' | 'axes' | 'labels' | 'style', ReactNode>> {
  const unit = 'unit' in f ? <Text name="Units" setting="unit" value={f.unit} set={(v = '') => change({ ...f, unit: v })} title="Does not convert the measurements" /> : null
  switch (f.kind) {
    case 'grid': return { main: (
      <GridFields grid={f} change={change} charts={charts} chosen={panel} onChoose={choosePanel} onAdd={open && ((at) => open(at, 'data'))}
        open={(add) => <OpenChart title="Add a panel from chart JSON" onChange={add} onFigure={(v) => add(v as PlainFigure)} />} fields={panelFields} />
    ) }
    case 'panels': return { main: <PanelsFields figure={f} change={change} />, axes: <PanelsAxes figure={f} change={change} /> }
    case 'radar': return { labels: (
      <Section name="Axis labels">
        <Fields>
          {f.axes.map((a, i) => <Text key={i} name={'Axis ' + (i + 1)} value={a.label} set={(label = '') => change({ ...f, axes: f.axes.map((v, j) => (i === j ? { ...v, label } : v)) })} />)}
        </Fields>
      </Section>
    ) }
    case 'matrix': return { style: <CellFields figure={f} change={change} />, labels: (
      <>
        {unit}
        <Section name="Column labels">
          <Fields>
            {f.columns.map((s, i) => <Text key={i} name={'Column ' + (i + 1)} value={s} set={(label = '') => change({ ...f, columns: f.columns.map((v, j) => (i === j ? label : v)) })} />)}
          </Fields>
        </Section>
      </>
    ) }
    case 'box': return { data: <PasteBoxes figure={f} change={change} />, main: <BoxGroups figure={f} change={change} />, axes: <>{unit}<BoxAxes figure={f} change={change} /></> }
    case 'histogram': return { axes: unit, style: (
      <Section name="Bars">
        <Fields>
          <Colour name="Bar colour" value={f.bins[0]?.color} usual={reportColors[0]} set={(color) => change({ ...f, bins: f.bins.map((b) => ({ ...b, color })) })} />
          <HatchField value={f.hatch} set={(hatch) => change(drop({ ...f, hatch }))} />
          <Check name="Print n with the title of the counts" value={f.showN} set={(showN) => change(drop({ ...f, showN }))} />
        </Fields>
      </Section>
    ) }
    default: return {}
  }
}
export const kindTitles = ({ figure: f, change }: { figure: Exclude<Figure, XYChart>; change: (figure: Figure) => void }) => (
  <>
    <Text name="Figure title" value={f.options.title} set={(title = '') => change({ ...f, options: { ...f.options, title } } as Figure)} />
    {f.kind !== 'distribution' && <Text name="Accessible description" title="For readers who cannot see the figure" value={f.options.description} set={(description = '') => change({ ...f, options: { ...f.options, description } } as Figure)} />}
  </>
)

export function figureParts(own: PartsOf): Part[] {
  const { figure: f, change, palette, page, inset, open, wrap, readings, looks } = own
  const xy = f.kind === 'xy' ? { chart: f, onChange: change } : undefined
  const print = { chart: f, onChange: change, page }
  const has = (keys: Parameters<typeof hasPublicationControls>[1]) => hasPublicationControls(f, keys, page)
  const kind = f.kind === 'xy' ? {} : kindFields({ ...own, figure: f }, (_, __, at) => open && (
    <Row><Button action={() => open(at)}>Edit the chart in panel {at + 1}</Button></Row>
  ))
  // The chart itself has a setting of this name as well, for the screen.
  const twin = f.kind === 'xy' || f.kind === 'panels'
  const legendName = twin ? { legend: 'Legend in print' } : f.kind === 'grid' ? { legend: 'Legend of each panel' } : undefined
  const parts: (Part | false)[] = [
    {
      id: 'data', name: 'Data', content: (
        <>
          {sourceOf(f)}
          {xy && <Measurements {...xy} />}
          {kind.data}
          {readings && <ChartTable chart={readings} />}
          <Section name="Chart file"><OpenChart onChange={change} onFigure={change} /></Section>
          {xy && (!page || !xy.chart.series.length) && <PasteBoxes change={change} />}
          {xy && !page && !inset && !!xy.chart.series.length && <SplitFields {...xy} toGrid={change} />}
          {xy && !inset && !xy.chart.options.split && !!xy.chart.series.length && <InsetFields chart={xy.chart} change={change} open={open && (() => open('inset'))} />}
          {wrap && !(f.kind === 'xy' && f.options.split) && (
            <Section name="Panel grid" note="Puts this chart on one page with others, as (a), (b) and so on.">
              <Row><Button action={wrap}>Put in a panel grid</Button></Row>
            </Section>
          )}
        </>
      ),
    },
    xy !== undefined && {
      id: 'series', name: 'Series', content: (
        <>
          <Section name="Chart type"><ViewFields {...xy} /></Section>
          <ChartSeriesFields {...xy} palette={palette} />
        </>
      ),
    },
    kind.main !== undefined && { id: f.kind === 'box' ? 'boxes' : 'panels', name: f.kind === 'box' ? 'Boxes' : 'Panels', content: kind.main },
    (xy !== undefined || kind.axes !== undefined || has(publicationParts.axes)) && {
      id: 'axes', name: 'Axes', content: (
        <>
          {xy && <AxesFields {...xy} />}
          {kind.axes && <Section name={f.kind === 'panels' ? 'Axes' : 'Values'}>{kind.axes}</Section>}
          <Section name="Frame, ticks and grid" note={f.kind === 'grid' ? 'For every panel without a setting of its own.' : undefined}>
            <Fields>
              {xy && <GridField {...xy} />}
              <PublicationControls {...print} keys={publicationParts.axes} names={twin ? { grid: 'Grid in print' } : undefined} />
            </Fields>
          </Section>
        </>
      ),
    },
    {
      id: 'labels', name: 'Labels', content: (
        <>
          <Section name="Title and labels" note={labelHint}>
            {xy ? <TitleFields {...xy} /> : f.kind !== 'xy' && kindTitles({ figure: f, change })}
            {has(publicationParts.labels) && <Fields><PublicationControls {...print} keys={publicationParts.labels} /></Fields>}
          </Section>
          {kind.labels}
          {(xy || f.kind === 'panels' || has(publicationParts.legend)) && (
            <Section name="Legend">
              <Fields>
                {xy && <LegendField {...xy} />}
                {f.kind === 'panels' && <PanelsLegend figure={f} change={change} />}
                <PublicationControls {...print} keys={publicationParts.legend} names={legendName} />
              </Fields>
            </Section>
          )}
          {xy && <LineFields {...xy} />}
          <SlopedLines {...print} />
          {xy && <RangeFields {...xy} />}
          {xy && !!xy.chart.series.length && <CountFields {...xy} />}
        </>
      ),
    },
    {
      id: 'style', name: 'Style', content: (
        <>
          {looks}
          <LookFields {...print} />
          {has(publicationParts.size) && <Section name={page ? 'Shape' : 'Printed size and shape'}><Fields><PublicationControls {...print} keys={publicationParts.size} /></Fields></Section>}
          {has(publicationParts.type) && <Section name={page ? 'Lines and markers' : 'Type, lines and markers'}><Fields><PublicationControls {...print} keys={publicationParts.type} /></Fields></Section>}
          {kind.style}
          {xy && <SizeFields {...xy} note="Used on screen, and where no printed width or style is set." />}
        </>
      ),
    },
  ]
  return parts.filter((p) => p !== false)
}
