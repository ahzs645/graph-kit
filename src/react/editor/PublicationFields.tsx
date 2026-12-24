/** The settings of a printed figure. The list of them, with its limits and help, is publicationFields. */
import {
  crossPlot, isCrossPlot, pageSettings, plainText, publicationFieldsFor, publicationTarget, publicationValue,
  type Figure, type Publication, type PublicationAspect, type PublicationField, type ReferenceLine,
} from '../../report.js'
import { Check, Choice, Colour, Dash, Num, Text } from '../fields.js'
import { Button, Fields, Items, Row, Section, Surface } from './surface.js'

type Key = keyof Publication
interface Edit<F extends Figure> {
  chart: F
  onChange: (chart: F) => void
  /** Settings of the grid this figure is a panel of. The page's own are left out here and the others are the defaults. */
  page?: Publication
}
const withPublication = <F extends Figure>({ chart, onChange }: Edit<F>, next: Publication, extra: Partial<F> = {}) => {
  const { publication: _, ...rest } = { ...chart, ...extra }
  const entries = Object.entries(next).filter(([, v]) => v !== undefined)
  onChange((entries.length ? { ...rest, publication: Object.fromEntries(entries) } : rest) as F)
}
const inPairs = (figure: Figure) => ['line', 'scatter', 'panels'].includes(publicationTarget(figure))
const fieldsOf = (figure: Figure, page?: Publication) => publicationFieldsFor(publicationTarget(figure)).filter((f) => !page || !(pageSettings as readonly string[]).includes(f.key))

/** Where the editor shows each setting. */
export const publicationParts = {
  look: ['preset'],
  size: ['widthMm', 'heightMm', 'aspect', 'orientation'],
  type: ['fontSizePt', 'fontFamily', 'lineWidthPt', 'markerSizePt'],
  axes: ['frame', 'ticks', 'minorTicks', 'grid'],
  legend: ['legend'],
  labels: ['panelLabel', 'showTitle'],
} satisfies Record<string, readonly Key[]>

/** The controls of some settings, without a frame. Nothing when none of them suits the figure. */
export function PublicationControls<F extends Figure>({ keys, names = {}, ...own }: Edit<F> & { keys: readonly Key[]; /** Other names, where the chart has a setting of the same name. */ names?: Partial<Record<Key, string>> }) {
  const { chart, page } = own
  const p: Publication = chart.publication ?? {}
  const preset = p.preset ?? 'screen'
  const control = (f: PublicationField) => {
    const value = p[f.key]
    const patch = (v: unknown) => withPublication(own, { ...p, [f.key]: v })
    const usual = page ? (publicationValue(page, f.key) as string | number | boolean | null) : f.default[preset]
    const shared = { name: (names[f.key] ?? f.label) + (f.unit ? ` (${f.unit})` : ''), title: f.help, setting: f.key }
    if (f.control === 'number')
      return <Num key={f.key} {...shared} value={value as number | undefined} set={patch} min={f.min} max={f.max} placeholder={usual === null ? 'Auto' : String(usual)} suggestions={f.suggestions} />
    if (f.control === 'text')
      return <Text key={f.key} {...shared} maxLength={f.maxLength} placeholder={usual === null ? '' : String(usual)} value={value as string | undefined} set={patch} />
    if (f.control === 'toggle')
      return <Check key={f.key} {...shared} value={(value ?? usual) === true} set={(v) => patch(v ?? false)} />
    if (f.control === 'choice')
      return <Choice key={f.key} {...shared} value={value as string | undefined} set={patch}
        choices={[['', `Default · ${f.choices!.find((c) => c.value === usual)?.label ?? 'as the chart'}`], ...f.choices!.map((c) => [c.value, c.label] as const)]} />
    if (f.control === 'aspect') {
      const aspect = p.aspect ?? { mode: 'free' as const }
      return [
        <Choice<PublicationAspect['mode']> key={f.key} {...shared} value={aspect.mode} choices={f.choices!.map((c) => [c.value as PublicationAspect['mode'], c.label] as const)}
          set={(mode) => patch(mode === 'free' ? undefined : mode === 'equal' ? { mode } : { mode, ratio: 'ratio' in aspect ? aspect.ratio : 1 })} />,
        'ratio' in aspect && (
          <Num key="ratio" name={aspect.mode === 'panel' ? 'Width ÷ height' : 'Y unit ÷ X unit'} value={aspect.ratio || undefined} set={(ratio) => patch({ ...aspect, ratio: ratio ?? 0 })} placeholder="1.5"
            {...(aspect.mode === 'panel' ? { step: f.step, min: f.min, max: f.max } : { step: 'any' as const, min: 0 })} />
        ),
      ]
    }
    return null
  }
  return <>{fieldsOf(chart, page).filter((f) => (keys as readonly string[]).includes(f.key)).map(control)}</>
}
export const hasPublicationControls = (figure: Figure, keys: readonly Key[], page?: Publication) => fieldsOf(figure, page).some((f) => (keys as readonly string[]).includes(f.key))

/** One click for a whole look, and one to be rid of it. Named presets and a palette would stand here too. */
export function LookFields<F extends Figure>(own: Edit<F>) {
  const { chart, page } = own, p: Publication = chart.publication ?? {}
  const line = chart.kind === 'xy' && publicationTarget(chart) === 'line'
  return (
    <Section name={page ? 'Shape and style of this panel' : 'Publication figure'}>
      <Row>
        {!page && <Button disabled={p.preset === 'journal'} action={() => withPublication(own, { ...p, preset: 'journal' })}>Journal style</Button>}
        {inPairs(chart) && (
          <Button help="Equal axes in a square, with the 1:1 line" disabled={isCrossPlot(p) || (chart.kind === 'xy' && (chart.options.xScale === 'time' || chart.series.some((v) => v.axis)))}
            action={() => withPublication(own, crossPlot(p), line && chart.kind === 'xy' ? ({ options: { ...chart.options, view: 'scatter', maxGap: undefined, stacked: undefined } } as Partial<F>) : {})}>
            1:1 cross plot
          </Button>
        )}
        <Button kind="danger apart" disabled={!chart.publication} help="Also the frame, ticks, legend and sloped lines that were set for print" action={() => withPublication(own, {})}>Clear print settings</Button>
      </Row>
      {hasPublicationControls(chart, publicationParts.look, page) && <Fields><PublicationControls {...own} keys={publicationParts.look} /></Fields>}
    </Section>
  )
}

/** Lines of any slope, such as the 1:1 line of a comparison. */
export function SlopedLines<F extends Figure>(own: Edit<F>) {
  if (!inPairs(own.chart)) return null
  const p: Publication = own.chart.publication ?? {}, lines = p.referenceLines ?? []
  const set = (next: ReferenceLine[]) => withPublication(own, { ...p, referenceLines: next.length ? next : undefined })
  return (
    <Section name="Sloped lines">
      <Items name="Sloped lines" items={lines.map((l) => ({ name: plainText(l.label ?? '') || 'No label', color: l.color ?? '#000000', state: `Y = ${l.slope} × X${l.intercept ? ` + ${l.intercept}` : ''}` }))}
        add={(choose) => (
          <Row>
            <Button disabled={lines.length >= 8} action={() => { set([...lines, { slope: 1 }]); choose(lines.length) }}>Add a sloped line</Button>
          </Row>
        )}>
        {(i) => {
          const l = lines[i], edit = (v: Partial<ReferenceLine>) => set(lines.map((old, j) => (j === i ? { ...old, ...v } : old)))
          return (
            <>
              <Fields key={i}>
                <Num name="Slope" value={l.slope} set={(slope) => edit({ slope: slope ?? 0 })} />
                <Num name="Intercept" value={l.intercept} placeholder="0" set={(intercept) => edit({ intercept })} />
                <Text name="Line label" value={l.label} set={(label) => edit({ label })} />
                <Dash value={l.dash} usual="4 3" set={(dash) => edit({ dash })} />
                <Colour name="Line colour" value={l.color} usual="#000000" set={(color) => edit({ color })} />
              </Fields>
              <Row>
                <Button kind="danger apart" action={() => set(lines.filter((_, j) => j !== i))}>Remove line</Button>
              </Row>
            </>
          )
        }}
      </Items>
    </Section>
  )
}

/** Controls for a figure's printed form, for use beside a host's own chart fields. They come from publicationFields. */
export function PublicationFields<F extends Figure>(own: Edit<F>) {
  const groups = [
    ['page', 'Page'],
    ['shape', 'Shape'],
    ['axes', 'Frame, ticks and grid'],
    ['style', 'Type, lines and legend'],
  ] as const
  const fields = fieldsOf(own.chart, own.page).filter((f) => f.control !== 'lines' && f.key !== 'preset')
  return (
    <Surface>
      <LookFields {...own} />
      {groups.map(([group, title]) => {
        const keys = fields.filter((f) => f.group === group).map((f) => f.key)
        return keys.length > 0 && <Section key={group} name={title}><Fields><PublicationControls {...own} keys={keys} /></Fields></Section>
      })}
      <SlopedLines {...own} />
    </Surface>
  )
}
