/** Every field of a figure of any kind, for the editor and for a host with its own dialog. */
import type { Figure, PlainFigure, Publication, XYChart } from '../../report.js'
import type { NamedChart } from '../GridFields.js'
import { kindFields, kindTitles } from './parts.js'
import { Settings, useSettings } from './Settings.js'
import { Section, Surface } from './surface.js'

/** Every field of a figure, as the editor shows them. A panel of a grid leaves the settings of the page to the grid. */
export function FigureFields({ figure, change, palette, page, open: _, inset, charts }: {
  figure: Figure
  change: (figure: Figure) => void
  palette?: readonly string[]
  page?: Publication
  /** No longer needed. The settings begin at the data where there is none yet. */
  open?: boolean
  /** The figure is the inset of another. */
  inset?: boolean
  charts?: readonly NamedChart[]
}) {
  const state = useSettings(figure)
  return <Surface><Settings state={state} figure={figure} change={change} palette={palette} page={page} inset={inset} charts={charts} /></Surface>
}

/** Edit presentation separately from observations, ranges, counts and weights. */
export function AnalysisFields({ figure, change, palette, charts }: { figure: Exclude<Figure, XYChart>; change: (v: Figure) => void; palette?: readonly string[]; charts?: readonly NamedChart[] }) {
  const panel = (own: PlainFigure, edit: (v: PlainFigure) => void, at: number) => (
    <FigureFields key={at} page={figure.publication ?? {}} figure={own} change={(v) => edit(v as PlainFigure)} palette={palette} />
  )
  const { data, main, axes, labels, style } = kindFields({ figure, change, charts }, panel)
  return (
    <Surface>
      <Section name="Title">{kindTitles({ figure, change })}</Section>
      {main}
      {axes && <Section name="Axes">{axes}</Section>}
      {labels}
      {style}
      {data}
    </Surface>
  )
}
