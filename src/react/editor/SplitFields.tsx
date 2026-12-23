/** One chart as a panel for each group, the groups of its readings, and how many readings there are. */
import { useState } from 'react'
import {
  pasteCounts, pasteGroups, plainText, splitChart, splitColumns, splitLimits, splitNames,
  type Grid, type Split, type SplitBy, type XYChart,
} from '../../report.js'
import { Area, Check, Choice, Num } from '../fields.js'
import { Button, Fields, Items, Row, Section } from './surface.js'
import { changeOptions, drop, reason, type Editable } from './types.js'

const kinds: Record<SplitBy, string> = { value: 'Its group, such as a site', month: 'Month', season: 'Season', year: 'Year', weekday: 'Day of the week', series: 'Series' }

/** One line for each point of a series, pasted from a spreadsheet. */
function PasteColumn({ chart, onChange, name, button, apply }: Editable & { name: (series: string, points: number) => string; button: string; apply: (chart: XYChart, text: string, at: number) => XYChart }) {
  const [target, choose] = useState('0')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const at = Math.min(Number(target), chart.series.length - 1), s = chart.series[at]
  return (
    <>
      {chart.series.length > 1 && <Choice name="For the series" value={String(at)} set={(v = '0') => { choose(v); setError('') }} choices={chart.series.map((v, i) => [String(i), plainText(v.name) || `Series ${i + 1}`] as const)} />}
      <Area name={name(plainText(s.name) || `series ${at + 1}`, s.points.length)} rows={4} value={text} set={setText} error={error || undefined} />
      <Row>
        <Button disabled={!text.trim()} action={() => {
          try {
            onChange(apply(chart, text, at))
            setText('')
            setError('')
          } catch (err) {
            setError(reason(err))
          }
        }}>
          {button}
        </Button>
      </Row>
    </>
  )
}

export function SplitFields({ chart, onChange, toGrid }: Editable & { /** Makes a grid of the panels, to edit each on its own. */ toGrid?: (grid: Grid) => void }) {
  const o = chart.options, split = o.split, dates = o.xScale === 'time'
  const [asking, ask] = useState(false)
  // A split that needs groups waits for them, so that the chart can be drawn all the while.
  const [wanted, want] = useState<SplitBy>()
  const change = (next?: Split) => changeOptions({ chart, onChange }, { split: next && drop(next) })
  const set = (patch: Partial<Split>) => change({ ...split!, ...patch })
  const grouped = chart.series.some((s) => s.groups)
  const lacks = (by?: SplitBy) => !!by && by !== 'series' && !grouped && !(dates && by !== 'value')
  const by = wanted ?? split?.by, needs = lacks(by)
  let names: string[] = [], bad = ''
  if (split && !lacks(split.by)) {
    try {
      names = splitNames(chart)
    } catch (err) {
      bad = reason(err)
    }
  }
  const splitBy = (next: SplitBy): Split => drop(split ? { ...split, by: next, order: undefined, seasons: next === 'season' ? split.seasons : undefined } : { by: next, showN: true })
  const start = (next?: SplitBy) => {
    want(lacks(next) ? next : undefined)
    if (!next || !lacks(next)) change(next && splitBy(next))
  }
  const move = (from: number, to: number) => {
    const next = [...names]
    next.splice(to, 0, ...next.splice(from, 1))
    set({ order: next })
  }
  return (
    <Section name="Split into panels" note={split ? undefined : 'Draws one small chart for each month, site or season, with shared axes.'}>
      <Fields>
        <Choice<SplitBy> name="One panel for each" setting="split" value={by} set={start} disabled={!!o.inset}
          title={o.inset ? 'A chart with an inset cannot be split' : undefined}
          choices={[['', 'No split'], ...(Object.keys(kinds) as SplitBy[]).map((k) => [k, kinds[k]] as const)]} />
        {split && (
          <>
            <Num name="Columns of panels" value={split.columns} placeholder={names.length ? String(splitColumns(names.length)) : 'Auto'} min={1} max={splitLimits.columns} step={1} set={(columns) => set({ columns })} />
            <Check name="Print n after each name" value={split.showN} set={(showN) => set({ showN })} />
            <Check name="Same X range" value={split.shareX ?? !dates} set={(on) => set({ shareX: on ? (dates ? true : undefined) : dates ? undefined : false })} />
            <Check name="Same Y range" value={split.shareY ?? true} set={(on) => set({ shareY: on ? undefined : false })} />
          </>
        )}
      </Fields>
      {bad && <p role="alert">{bad}</p>}
      {split && names.length > 1 && (
        <Section name={`Order of the panels · ${names.length}`}>
          <Items name="Panels in order" items={names.map((name) => ({ name: plainText(name) }))}>
            {(i, choose) => (
              <Row>
                <Button label="Move this panel earlier" disabled={i === 0} action={() => { move(i, i - 1); choose(i - 1) }}>Move earlier</Button>
                <Button label="Move this panel later" disabled={i === names.length - 1} action={() => { move(i, i + 1); choose(i + 1) }}>Move later</Button>
                <Button kind="apart" disabled={!split.order} action={() => set({ order: undefined })}>Usual order</Button>
              </Row>
            )}
          </Items>
        </Section>
      )}
      {by && by !== 'series' && (needs || asking || !dates || grouped) && (
        grouped && !asking ? <Row><Button action={() => ask(true)}>Replace the groups</Button></Row> : (
          <Section name="Group of each point" note={needs ? 'The chart is split once these are in.' : undefined}>
            <PasteColumn chart={chart} onChange={(next) => { onChange(wanted ? { ...next, options: { ...next.options, split: splitBy(wanted) } } : next); want(undefined); ask(false) }} apply={pasteGroups} button="Apply groups"
              name={(name, n) => `One line for each of the ${n} points of ${name}: ${by === 'value' ? 'its site or group' : 'its date, such as 2024-03-05' + (by === 'month' ? ', or its month' : '')}.`} />
          </Section>
        )
      )}
      {split && toGrid && !bad && names.length > 0 && names.length <= splitLimits.panels && (
        <Row><Button help="The panels then have their own data and settings, and no longer follow this chart" action={() => toGrid(splitChart(chart).grid)}>Turn into separate panels</Button></Row>
      )}
    </Section>
  )
}

/** The number of readings, printed where the chart has groups. */
export function CountFields({ chart, onChange }: Editable) {
  const o = chart.options, bars = o.view === 'bar', known = chart.series.some((s) => s.counts)
  const [asking, ask] = useState(false)
  return (
    <Section name="Number of readings">
      <Fields>
        <Check name={bars ? 'Print n under each group' : 'Print n for each series'} value={o.showN} disabled={bars && !known} set={(showN) => changeOptions({ chart, onChange }, { showN })} />
      </Fields>
      {bars && known && !asking && <Row><Button action={() => ask(true)}>Replace the numbers</Button></Row>}
      {bars && (!known || asking) && (
        <PasteColumn chart={chart} button="Apply the numbers" apply={(c, text, at) => { const next = pasteCounts(c, text, at); return { ...next, options: { ...next.options, showN: true } } }} onChange={(next) => { onChange(next); ask(false) }}
          name={(name, n) => `Readings behind each of the ${n} bars of ${name}, one number on each line.`} />
      )}
    </Section>
  )
}
