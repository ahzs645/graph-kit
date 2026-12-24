/** The plots of a panels figure: each plot, its traces and its reference values, with one chosen at a time. */
import { plainText, reportColors, type Panel, type Panels } from '../../report.js'
import { Check, Choice, Colour, HatchField, Num, Text } from '../fields.js'
import { MarkerFields } from './ChartSeriesFields.js'
import { Button, Fields, Items, Row, Section } from './surface.js'
import { place } from './types.js'

type PanelEdit = { panel: Panel; patch: (value: Partial<Panel>) => void }

/** The colour of a trace without one of its own. */
const usual = (k: number) => reportColors[k % reportColors.length]

function Traces({ panel: p, patch }: PanelEdit) {
  return (
    <Section name={`Series · ${p.series.length}`}>
      <Items name={`Series of ${plainText(p.label)}`} items={p.series.map((s, k) => ({ name: plainText(s.name), color: s.color ?? usual(k), ...(s.hidden ? { state: 'Hidden' } : {}) }))}>
        {(k) => {
          const s = p.series[k]
          const update = (value: Partial<Panel['series'][number]>) => patch({ series: p.series.map((z, l) => (k === l ? { ...z, ...value } : z)) })
          return (
            <Fields key={k}>
              <Text wide name="Series name" value={s.name} set={(name = '') => update({ name })} />
              {p.series.length > 1 && <Check name="Show in chart" value={!s.hidden} disabled={!s.hidden && !p.series.some((other, j) => j !== k && !other.hidden)} set={(v) => update({ hidden: !v })} />}
              <Colour name="Line colour" value={s.color} usual={usual(k)} set={(color) => update({ color })} />
              <Choice<'points' | 'dashed' | 'line'> name="Marks" value={s.marksOnly ? 'points' : s.dashed ? 'dashed' : 'line'} choices={[['line', 'Line'], ['dashed', 'Dashed line'], ['points', 'Points']]}
                set={(v) => update({ marksOnly: v === 'points', dashed: v === 'dashed' })} />
              <MarkerFields value={s} edit={update} />
              {([['area', 'Fill under the line'], ['ends', 'Mark the start and end'], ['grades', 'Grade bars']] as const).map(([option, name]) => (
                <Check key={option} name={name} value={s[option] === true} set={(v) => update({ [option]: v ?? false })} />
              ))}
              {(s.area || s.hatch || s.points.some((q) => q.range)) && <HatchField value={s.hatch} set={(hatch) => update({ hatch })} />}
              {s.band !== undefined && <Text name="Range label" value={s.band} set={(band = '') => update({ band })} />}
            </Fields>
          )
        }}
      </Items>
    </Section>
  )
}

function References({ panel: p, patch }: PanelEdit) {
  const guides = p.references ?? []
  return (
    <Section name="Reference lines">
      <Items name={`Reference lines of ${plainText(p.label)}`} items={guides.map((g) => ({ name: plainText(g.label) || 'No label', color: g.color ?? '#b45309', state: Number.isFinite(g.value) ? place(g.value) : 'No value' }))}
        add={(choose) => (
          <Row>
            <Button disabled={guides.length >= 16} action={() => { patch({ references: [...guides, { label: 'Reference', value: p.domain?.[0] ?? 0, extendScale: true }] }); choose(guides.length) }}>Add reference line</Button>
          </Row>
        )}>
        {(k) => {
          const g = guides[k], update = (value: Partial<typeof g>) => patch({ references: guides.map((v, j) => (j === k ? { ...v, ...value } : v)) })
          return (
            <>
              <Fields key={k}>
                <Text name="Reference label" value={g.label} set={(label = '') => update({ label })} />
                <Num name="Reference value" placeholder="" value={Number.isFinite(g.value) ? g.value : undefined} set={(value = NaN) => update({ value })} />
                <Colour name="Reference colour" value={g.color} usual="#b45309" set={(color) => update({ color })} />
                <Check name="Extend auto scale" value={!!g.extendScale} set={(v) => update({ extendScale: v ?? false })} />
                <Check name="Dashed" value={g.dashed !== false} set={(v) => update({ dashed: v ?? false })} />
              </Fields>
              <Row>
                <Button kind="danger apart" action={() => patch({ references: guides.filter((_, j) => j !== k) })}>Remove reference</Button>
              </Row>
            </>
          )
        }}
      </Items>
    </Section>
  )
}

export function PanelsFields({ figure: f, change }: { figure: Panels; change: (figure: Panels) => void }) {
  return (
    <Section name={`Panels · ${f.panels.length}`} setting="panels">
      <Items name="Panels" list="panels" items={f.panels.map((p, i) => ({ name: `Panel ${i + 1}${p.label.trim() ? ` · ${plainText(p.label)}` : ''}` }))}>
        {(i) => {
          const panel = f.panels[i]
          const patch = (value: Partial<Panel>) => change({ ...f, panels: f.panels.map((v, j) => (i === j ? { ...v, ...value } : v)) })
          return (
            <div className="gk-stack" key={i}>
              <Fields>
                <Text name="Panel label" value={panel.label} set={(label = '') => patch({ label })} />
                <Text name="Panel units" setting="panelUnit" value={panel.unit} set={(unit = '') => patch({ unit })} />
                <Check name="Reverse the values" title="Runs from high to low" value={panel.yReverse} set={(yReverse) => patch({ yReverse })} />
              </Fields>
              <Traces panel={panel} patch={patch} />
              <References panel={panel} patch={patch} />
            </div>
          )
        }}
      </Items>
    </Section>
  )
}
export function PanelsAxes({ figure: f, change }: { figure: Panels; change: (figure: Panels) => void }) {
  return (
    <Fields>
      <Text wide name="Horizontal axis" setting="xLabel" value={f.xLabel} set={(xLabel = '') => change({ ...f, xLabel })} />
      <Check name="Reverse the horizontal axis" title="Runs from high to low, such as wavenumbers" value={f.xReverse} set={(v) => change({ ...f, xReverse: v })} />
      <Check name="Include zero on automatic axes" value={f.zeroBaseline} set={(v) => change({ ...f, zeroBaseline: v ?? false })} />
      <Check name="Grid lines" value={f.grid ?? true} set={(v) => change({ ...f, grid: v ?? false })} />
      <Check name="Vertical grid" value={f.verticalGrid} set={(v) => change({ ...f, verticalGrid: v ?? false })} />
    </Fields>
  )
}
export const PanelsLegend = ({ figure: f, change }: { figure: Panels; change: (figure: Panels) => void }) => (
  <Check name="Series legend" value={f.legend ?? true} set={(v) => change({ ...f, legend: v ?? false })} />
)
