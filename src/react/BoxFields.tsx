/** Fields for box plots, and a box plot from pasted readings. */
import { useState } from 'react'
import { boxCaption, pasteBoxes, reportColors, whiskerRules, type Boxes, type Whiskers } from '../report.js'
import { Choice, Colour, Num, Text } from './fields.js'

const names: Record<Whiskers, string> = { tukey: 'Last reading within 1.5 IQR', range: 'Lowest and highest reading', 'p5-p95': '5th and 95th percentile', 'p10-p90': '10th and 90th percentile' }
const drop = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

export function PasteBoxes({ figure, change }: { figure?: Boxes; change: (figure: Boxes) => void }) {
  const [text, setText] = useState('')
  const [whiskers, choose] = useState<Whiskers>(figure?.whiskers ?? 'tukey')
  const [error, setError] = useState('')
  return (
    <details>
      <summary>{figure ? 'Replace the readings' : 'Box plot from readings'}</summary>
      <Choice<Whiskers> name="Whiskers end at" value={whiskers} set={(v) => choose(v ?? 'tukey')} choices={whiskerRules.map((v) => [v, names[v]] as const)} />
      <label>
        One row for each reading: its group and the value, or its group, a second group and the value.
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="button" disabled={!text.trim()} onClick={() => {
        try {
          const made = pasteBoxes(text, figure?.unit ?? '', whiskers)
          const { source: _, ...look } = figure ?? made
          change({ ...look, whiskers: made.whiskers, boxes: made.boxes, domain: undefined } as Boxes)
          setText('')
          setError('')
        } catch (err) {
          setError(String(err))
        }
      }}>
        Make the boxes
      </button>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}

export function BoxFields({ figure: f, change }: { figure: Boxes; change: (figure: Boxes) => void }) {
  const set = (patch: Partial<Boxes>) => change(drop({ ...f, ...patch }))
  const groups = [...new Set(f.boxes.flatMap((b) => (b.group === undefined ? [] : [b.group])))]
  const end = (i: 0 | 1, v: number | undefined) => {
    if (v === undefined) return set({ domain: undefined })
    const all = f.boxes.flatMap(({ summary: s }) => (s ? [s.min, s.max, ...(s.outliers ?? [])] : []))
    const now: [number, number] = [f.domain?.[0] ?? all.reduce((a, b) => Math.min(a, b), Infinity), f.domain?.[1] ?? all.reduce((a, b) => Math.max(a, b), -Infinity)]
    now[i] = v
    set({ domain: now })
  }
  return (
    <>
      <div className="gk-row">
        <Text name="Group axis title" value={f.labelTitle} set={(labelTitle) => set({ labelTitle })} />
        <Choice<'log'> name="Value scale" value={f.scale} set={(scale) => set({ scale })} choices={[['', 'Linear'], ['log', 'Log']]} />
        <Num name="Value minimum" value={f.domain?.[0]} set={(v) => end(0, v)} />
        <Num name="Value maximum" value={f.domain?.[1]} set={(v) => end(1, v)} />
      </div>
      <div className="gk-row">
        {(groups.length ? groups : ['Boxes']).map((name, i) => (
          <Colour key={name} name={`Colour of ${name}`} value={f.colors?.[i]} usual={groups.length ? reportColors[i % reportColors.length] : '#b5d0cb'}
            set={(color) => set({ colors: (groups.length ? groups : ['']).map((_, j) => (i === j ? color : (f.colors?.[j] ?? reportColors[j % reportColors.length]))) })} />
        ))}
      </div>
      {!f.whiskers && (
        <Choice<Whiskers> name="Whiskers of these boxes end at" value={f.whiskers} set={(whiskers) => set({ whiskers })} choices={[['', 'Not stated'], ...whiskerRules.map((v) => [v, names[v]] as const)]} />
      )}
      <p>For the caption: {boxCaption(f)}</p>
      <PasteBoxes figure={f} change={change} />
    </>
  )
}
