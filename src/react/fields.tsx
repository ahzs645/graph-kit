/** Labelled controls that give undefined for an empty value. Each shows what is wrong with its value right below it. */
import { createContext, useContext, useId, type ReactNode } from 'react'
import { hatches, type Hatch } from '../print-hatch.js'
import { parseTime } from '../report-time.js'

/** The control whose change the chart cannot be drawn with, and why. `pending` while the author still types. */
export const ProblemContext = createContext<{ id: string; message?: string; pending: boolean } | null>(null)

interface Shared {
  name: ReactNode
  /** Help, as a tooltip and for screen readers. */
  title?: string
  /** What the figure check calls this setting when it leads here. */
  setting?: string
  /** Takes the whole row. */
  wide?: boolean
}
type Aria = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true; title?: string; 'aria-label'?: string }

/** A label, its control and a message. `hideLabel` names the control without showing the name, as in a table of ticks. */
export function Field({ name, title, setting, wide, error, check, hideLabel, children }: Shared & {
  error?: string; check?: boolean; hideLabel?: boolean; children: (aria: Aria) => ReactNode
}) {
  const id = useId(), problem = useContext(ProblemContext)
  const message = problem?.pending ? undefined : error ?? (problem?.id === id ? problem.message : undefined)
  const aria: Aria = {
    id, ...(title ? { title } : {}), ...(message ? { 'aria-describedby': id + 'e', 'aria-invalid': true as const } : {}),
    ...(hideLabel ? { 'aria-label': String(name) } : {}),
  }
  const label = hideLabel ? null : <label htmlFor={id} title={title}>{name}</label>
  return (
    <div className={'gk-field' + (check ? ' gk-check' : '') + (wide ? ' gk-wide' : '')} data-setting={setting}>
      {check ? <span>{children(aria)}{label}</span> : <>{label}{children(aria)}</>}
      {message && <p id={id + 'e'} role="alert">{message}</p>}
    </div>
  )
}

const limits = (value: number | undefined, min?: number, max?: number) =>
  value === undefined || !Number.isFinite(value) || ((min === undefined || value >= min) && (max === undefined || value <= max)) ? undefined
    : min === undefined ? `Enter ${max} or less.` : max === undefined ? `Enter ${min} or more.` : `Enter a number from ${min} to ${max}.`

export function Num({ name, value, set, placeholder = 'Auto', title, setting, wide, hideLabel, suggestions, ...more }: Shared & {
  value: number | undefined; set: (v: number | undefined) => void; placeholder?: string; min?: number; max?: number; step?: number | 'any'; disabled?: boolean; hideLabel?: boolean
  suggestions?: readonly { value: number; label: string }[]
}) {
  return (
    <Field name={name} title={title} setting={setting} wide={wide} hideLabel={hideLabel} error={limits(value, more.min, more.max)}>
      {(aria) => (
        <>
          <input type="number" step="any" placeholder={placeholder} value={value ?? ''} onChange={(e) => set(e.target.value === '' ? undefined : Number(e.target.value))} {...more} {...aria} list={suggestions && aria.id + 'l'} />
          {suggestions && (
            <datalist id={aria.id + 'l'}>
              {suggestions.map((s) => (
                <option key={s.value} value={s.value} label={s.label} />
              ))}
            </datalist>
          )}
        </>
      )}
    </Field>
  )
}
export function Text({ name, value, set, placeholder, maxLength = 200, hideLabel, ...shared }: Shared & { value: string | undefined; set: (v: string | undefined) => void; placeholder?: string; maxLength?: number; hideLabel?: boolean }) {
  return (
    <Field name={name} hideLabel={hideLabel} {...shared}>
      {(aria) => <input maxLength={maxLength} placeholder={placeholder} value={value ?? ''} onChange={(e) => set(e.target.value || undefined)} {...aria} />}
    </Field>
  )
}
/** A long text to paste. */
export function Area({ name, value, set, rows = 5, ...shared }: Shared & { value: string; set: (v: string) => void; rows?: number; error?: string }) {
  return (
    <Field name={name} {...shared}>
      {(aria) => <textarea rows={rows} value={value} onChange={(e) => set(e.target.value)} {...aria} />}
    </Field>
  )
}
export function Choice<T extends string>({ name, value, set, choices, disabled, ...shared }: Shared & { value: T | '' | undefined; set: (v: T | undefined) => void; choices: readonly (readonly [T | '', string])[]; disabled?: boolean }) {
  return (
    <Field name={name} {...shared}>
      {(aria) => (
        <select value={value ?? ''} disabled={disabled} onChange={(e) => set((e.target.value || undefined) as T | undefined)} {...aria}>
          {choices.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}
export function Check({ name, value, set, disabled, ...shared }: Shared & { value: boolean | undefined; set: (v: true | undefined) => void; disabled?: boolean }) {
  return (
    <Field check name={name} {...shared}>
      {(aria) => <input type="checkbox" disabled={disabled} checked={!!value} onChange={(e) => set(e.target.checked || undefined)} {...aria} />}
    </Field>
  )
}
export function Colour({ name, value, usual, set, ...shared }: Shared & { value: string | undefined; usual: string; set: (v: string) => void }) {
  return (
    <Field name={name} {...shared}>
      {(aria) => <input type="color" value={value ?? usual} onChange={(e) => set(e.target.value)} {...aria} />}
    </Field>
  )
}
export const dashChoices = [['', 'Solid'], ['4 3', 'Dashed'], ['1 2', 'Dotted'], ['6 3 2 3', 'Dash-dot']] as const
/** A dash with a usual value of its own. */
export function Dash({ name = 'Line style', value, usual, set, ...shared }: Omit<Shared, 'name'> & { name?: string; value: string | undefined; usual: string; set: (v: string) => void }) {
  const now = value ?? usual
  return <Choice name={name} value={now} set={(v) => set(v ?? '')} choices={[...dashChoices, ...(dashChoices.some(([v]) => v === now) ? [] : [[now, now] as const])]} {...shared} />
}
const hatchNames: Record<Hatch, string> = { diagonal: 'Diagonal', 'back-diagonal': 'Back diagonal', cross: 'Crossed diagonal', horizontal: 'Horizontal', vertical: 'Vertical', grid: 'Grid' }
/** Lines within a bar or an area. */
export const HatchField = ({ name = 'Hatching', value, set, ...shared }: Partial<Shared> & { value: Hatch | null | undefined; set: (v: Hatch | undefined) => void }) => (
  <Choice<Hatch> name={name} value={value ?? undefined} set={set} title="Tells areas apart without colour" choices={[['', 'None'], ...hatches.map((v) => [v, hatchNames[v]] as const)]} {...shared} />
)
/** A position on an axis: a number, or a day on a date axis. */
export function Position({ name, value, set, time, placeholder = 'Auto', hideLabel, ...shared }: Shared & { value: number | undefined; set: (v: number | undefined) => void; time?: boolean; placeholder?: string; hideLabel?: boolean }) {
  if (!time) return <Num name={name} value={value} set={set} placeholder={placeholder} hideLabel={hideLabel} {...shared} />
  const day = value === undefined || Math.abs(value) > 8.6e15 ? '' : new Date(value).toISOString().slice(0, 10)
  return (
    <Field name={name} hideLabel={hideLabel} {...shared}>
      {(aria) => <input {...aria} type="date" value={day} onChange={(e) => set(e.target.value ? parseTime(e.target.value) : undefined)} />}
    </Field>
  )
}
/** A chart file from the author's computer. */
export function FileField({ name, accept, open, error, ...shared }: Shared & { accept: string; open: (file: File) => void; error?: string }) {
  return (
    <Field name={name} error={error || undefined} {...shared}>
      {(aria) => (
        <input type="file" accept={accept} onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) open(file)
        }} {...aria} />
      )}
    </Field>
  )
}
