/** Small labelled controls that give undefined for an empty value. */
import type { ReactNode } from 'react'

export function Num({ name, value, set, placeholder = 'Auto', ...more }: {
  name: ReactNode; value: number | undefined; set: (v: number | undefined) => void; placeholder?: string; min?: number; max?: number; step?: number | 'any'; title?: string; disabled?: boolean
}) {
  return (
    <label title={more.title}>
      {name}
      <input type="number" step="any" placeholder={placeholder} value={value ?? ''} onChange={(e) => set(e.target.value === '' ? undefined : Number(e.target.value))} {...more} />
    </label>
  )
}
export function Text({ name, value, set, placeholder }: { name: string; value: string | undefined; set: (v: string | undefined) => void; placeholder?: string }) {
  return (
    <label>
      {name}
      <input maxLength={200} placeholder={placeholder} value={value ?? ''} onChange={(e) => set(e.target.value || undefined)} />
    </label>
  )
}
export function Choice<T extends string>({ name, value, set, choices, title }: { name: string; value: T | '' | undefined; set: (v: T | undefined) => void; choices: readonly (readonly [T | '', string])[]; title?: string }) {
  return (
    <label title={title}>
      {name}
      <select value={value ?? ''} onChange={(e) => set((e.target.value || undefined) as T | undefined)}>
        {choices.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Check({ name, value, set, disabled, title }: { name: string; value: boolean | undefined; set: (v: true | undefined) => void; disabled?: boolean; title?: string }) {
  return (
    <label title={title}>
      <span>
        <input type="checkbox" disabled={disabled} checked={!!value} onChange={(e) => set(e.target.checked || undefined)} /> {name}
      </span>
    </label>
  )
}
export function Colour({ name, value, usual, set }: { name: string; value: string | undefined; usual: string; set: (v: string) => void }) {
  return (
    <label>
      {name}
      <input type="color" value={value ?? usual} onChange={(e) => set(e.target.value)} />
    </label>
  )
}
export const dashChoices = [['', 'Solid'], ['4 3', 'Dashed'], ['1 2', 'Dotted'], ['6 3 2 3', 'Dash-dot']] as const
/** A dash with a usual value of its own. */
export function Dash({ name = 'Line style', value, usual, set }: { name?: string; value: string | undefined; usual: string; set: (v: string) => void }) {
  const now = value ?? usual
  return (
    <label>
      {name}
      <select value={now} onChange={(e) => set(e.target.value)}>
        {[...dashChoices, ...(dashChoices.some(([v]) => v === now) ? [] : [[now, now] as const])].map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}
