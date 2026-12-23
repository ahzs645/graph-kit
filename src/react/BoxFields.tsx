/** Fields for box plots, and a box plot from pasted readings. */
import { useState } from 'react'
import { boxCaption, pasteBoxes, plainText, reportColors, whiskerRules, type Boxes, type Whiskers } from '../report.js'
import { Button, Fields, Row, Section } from './editor/surface.js'
import { drop, reason } from './editor/types.js'
import { Area, Check, Choice, Colour, HatchField, Num, Text } from './fields.js'

const names: Record<Whiskers, string> = { tukey: 'Last reading within 1.5 IQR', range: 'Lowest and highest reading', 'p5-p95': '5th and 95th percentile', 'p10-p90': '10th and 90th percentile' }
type BoxEdit = { figure: Boxes; change: (figure: Boxes) => void }

export function PasteBoxes({ figure, change }: { figure?: Boxes; change: (figure: Boxes) => void }) {
  const [text, setText] = useState('')
  const [whiskers, choose] = useState<Whiskers>(figure?.whiskers ?? 'tukey')
  const [error, setError] = useState('')
  return (
    <Section name={figure ? 'Replace the readings' : 'Box plot from readings'}>
      <Choice<Whiskers> name="Whiskers end at" value={whiskers} set={(v) => choose(v ?? 'tukey')} choices={whiskerRules.map((v) => [v, names[v]] as const)} />
      <Area name="One row for each reading: its group and the value, or its group, a second group and the value." setting={figure && 'paste'} value={text} set={setText} error={error || undefined} />
      <Row>
        <Button disabled={!text.trim()} action={() => {
          try {
            const made = pasteBoxes(text, figure?.unit ?? '', whiskers)
            const { source: _, ...look } = figure ?? made
            change({ ...look, whiskers: made.whiskers, boxes: made.boxes, domain: undefined } as Boxes)
            setText('')
            setError('')
          } catch (err) {
            setError(reason(err))
          }
        }}>
          Make the boxes
        </Button>
      </Row>
    </Section>
  )
}

/** The scale and the title of the groups. */
export function BoxAxes({ figure: f, change }: BoxEdit) {
  const set = (patch: Partial<Boxes>) => change(drop({ ...f, ...patch }))
  const end = (i: 0 | 1, v: number | undefined) => {
    if (v === undefined) return set({ domain: undefined })
    const all = f.boxes.flatMap(({ summary: s }) => (s ? [s.min, s.max, ...(s.outliers ?? [])] : []))
    const now: [number, number] = [f.domain?.[0] ?? all.reduce((a, b) => Math.min(a, b), Infinity), f.domain?.[1] ?? all.reduce((a, b) => Math.max(a, b), -Infinity)]
    now[i] = v
    set({ domain: now })
  }
  return (
    <Fields>
      <Text name="Group axis title" value={f.labelTitle} set={(labelTitle) => set({ labelTitle })} />
      <Choice<'log'> name="Value scale" value={f.scale} set={(scale) => set({ scale })} choices={[['', 'Linear'], ['log', 'Log']]} />
      <Num name="Value minimum" setting="valueMin" value={f.domain?.[0]} set={(v) => end(0, v)} />
      <Num name="Value maximum" value={f.domain?.[1]} set={(v) => end(1, v)} />
    </Fields>
  )
}
/** The names and colours of the groups, and what the whiskers stand for. */
export function BoxGroups({ figure: f, change }: BoxEdit) {
  const set = (patch: Partial<Boxes>) => change(drop({ ...f, ...patch }))
  const groups = [...new Set(f.boxes.flatMap((b) => (b.group === undefined ? [] : [b.group])))]
  return (
    <>
      <Section name="Colours">
        <Fields>
          {(groups.length ? groups : ['Boxes']).map((name, i) => (
            <Colour key={name} name={`Colour of ${plainText(name)}`} value={f.colors?.[i]} usual={groups.length ? reportColors[i % reportColors.length] : '#b5d0cb'}
              set={(color) => set({ colors: (groups.length ? groups : ['']).map((_, j) => (i === j ? color : (f.colors?.[j] ?? reportColors[j % reportColors.length]))) })} />
          ))}
        </Fields>
      </Section>
      <Section name="Hatching and number of readings">
        <Fields>
          {(groups.length ? groups : ['Boxes']).map((name, i) => (
            <HatchField key={name} name={`Hatching of ${plainText(name)}`} value={f.hatches?.[i]}
              set={(hatch) => {
                const next = (groups.length ? groups : ['']).map((_, j) => (i === j ? hatch ?? null : f.hatches?.[j] ?? null))
                set({ hatches: next.some(Boolean) ? next : undefined })
              }} />
          ))}
          <Check name="Print n beside each label" value={f.showN !== false} set={(v) => set({ showN: v ? undefined : false })} />
        </Fields>
      </Section>
      <Section name="Whiskers" note={<>For the caption: {boxCaption(f)}</>}>
        {!f.whiskers && (
          <Choice<Whiskers> name="Whiskers of these boxes end at" setting="whiskers" value={f.whiskers} set={(whiskers) => set({ whiskers })} choices={[['', 'Not stated'], ...whiskerRules.map((v) => [v, names[v]] as const)]} />
        )}
      </Section>
      <Section name="Group labels">
        <Fields>
          {f.boxes.map((b, i) => (
            <Text key={i} name={'Group ' + (i + 1) + (b.group ? ', ' + b.group : '')} value={b.label}
              set={(label = '') => change({ ...f, boxes: f.boxes.map((v, j) => (i === j || (b.group !== undefined && v.label === b.label) ? { ...v, label } : v)) })} />
          ))}
        </Fields>
      </Section>
    </>
  )
}
/** All of these under each other. */
export function BoxFields(own: BoxEdit) {
  return (
    <>
      <BoxAxes {...own} />
      <BoxGroups {...own} />
      <PasteBoxes {...own} />
    </>
  )
}
