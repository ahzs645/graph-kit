/** A small chart in a corner of another one. It starts as a copy, to be cut to a part of the axes. */
import { fitBoxes, type Figure, type Inset, type XYChart } from '../../report.js'
import { Check, Choice, Num } from '../fields.js'
import { Button, Fields, Row, Section } from './surface.js'
import { cornerName, drop } from './types.js'

type Edit = { chart: XYChart; change: (chart: Figure) => void }
const setInset = ({ chart, change }: Edit, next?: Inset) => {
  const { inset: _, ...options } = chart.options
  change({ ...chart, options: next ? { ...options, inset: next } : options })
}
/** Put an edited chart back into the inset. */
export function changeInsetChart(own: Edit, next: Figure) {
  if (next.kind !== 'xy') return
  const o = next.options, whole = [o.xMin, o.xMax, o.yMin, o.yMax].every((v) => v !== undefined)
  setInset(own, drop({ ...own.chart.options.inset!, chart: next, ...(whole ? {} : { outline: undefined }) }))
}

export function InsetFields({ chart, change, open }: Edit & { /** Shows the settings of the chart in the inset. */ open?: () => void }) {
  const own = { chart, change }, { inset, ...options } = chart.options
  if (!inset) {
    const start = () => {
      const { title: _t, xLabel: _x, yLabel: _y, annotations: _a, shades: _s, ...rest } = options
      const series = chart.series.map(({ fit: _f, labels: _l, agreement: _g, ...s }) => s)
      const { aspect: _p, legend: _l, panelLabel: _n, heightMm: _h, widthMm: _w, ...publication } = chart.publication ?? {}
      setInset(own, { chart: { kind: 'xy', version: 1, series, options: { ...rest, legend: 'none' }, ...(Object.keys(publication).length ? { publication } : {}) } })
    }
    return (
      <Section name="Inset" note="A small chart in a corner, for example of a part of the axes. It starts as a copy.">
        <Row><Button action={start}>Add an inset</Button></Row>
      </Section>
    )
  }
  const patch = (p: Partial<Inset>) => setInset(own, drop({ ...inset, ...p }))
  const { xMin, xMax, yMin, yMax } = inset.chart.options
  const cut = [xMin, xMax, yMin, yMax].every((v) => v !== undefined)
  return (
    <Section name="Inset">
      <Fields>
        <Choice<NonNullable<Inset['corner']>> name="Corner" value={inset.corner} set={(corner) => patch({ corner })} choices={[['', 'Where there is room'], ...fitBoxes.map((v) => [v, cornerName(v)] as const)]} />
        <Num name="Share of the width" value={inset.width} set={(width) => patch({ width })} placeholder="0.4" min={0.2} max={0.7} step={0.05} />
        <Num name="Share of the height" value={inset.height} set={(height) => patch({ height })} placeholder="0.4" min={0.2} max={0.7} step={0.05} />
        <Check name="Outline its part of the plot" value={inset.outline} disabled={!cut} title="Needs all four limits of the inset" set={(outline) => patch({ outline })} />
      </Fields>
      <Row>
        {open && <Button action={open}>Edit the chart in the inset</Button>}
        <Button kind="danger apart" action={() => setInset(own)}>Remove inset</Button>
      </Row>
    </Section>
  )
}
