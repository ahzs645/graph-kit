/** The named parts of the settings, one shown at a time. */
import type { KeyboardEvent, ReactNode } from 'react'

export interface Part {
  id: string
  name: string
  content: ReactNode
  /** A short count after the name, with what it counts for screen readers. */
  count?: { shown: string; means: string }
}

const tabId = (base: string, part: string) => `${base}-tab-${part}`
const panelId = (base: string, part: string) => `${base}-part-${part}`

export function Tabs({ idOf, label, parts, at, choose }: { /** The start of the ids of a part and its tab. */ idOf: (part: Part) => string; label: string; parts: readonly Part[]; at: string; choose: (id: string) => void }) {
  const move = (e: KeyboardEvent) => {
    const now = parts.findIndex((p) => p.id === at), last = parts.length - 1
    const to = ({ ArrowRight: now === last ? 0 : now + 1, ArrowLeft: now === 0 ? last : now - 1, Home: 0, End: last } as Record<string, number>)[e.key]
    if (to === undefined) return
    e.preventDefault()
    choose(parts[to].id)
    document.getElementById(tabId(idOf(parts[to]), parts[to].id))?.focus()
  }
  return (
    <div role="tablist" className="gk-tabs" aria-label={label} onKeyDown={move}>
      {parts.map((p) => (
        <button key={p.id} type="button" role="tab" id={tabId(idOf(p), p.id)} aria-controls={panelId(idOf(p), p.id)} aria-selected={p.id === at} tabIndex={p.id === at ? 0 : -1} onClick={() => choose(p.id)}>
          {p.name}
          {p.count && <span className="gk-count" aria-label={p.count.means}>{p.count.shown}</span>}
        </button>
      ))}
    </div>
  )
}

/** Every part stays in the page, so that text typed but not applied yet survives a look at another part. */
export function TabPanel({ base, part, shown, named = true }: { base: string; part: Part; shown: boolean; /** Its tab is in the page. */ named?: boolean }) {
  return (
    <div role="tabpanel" tabIndex={-1} className="gk-stack" id={panelId(base, part.id)} {...(named ? { 'aria-labelledby': tabId(base, part.id) } : { 'aria-label': part.name })} hidden={!shown}>
      {part.content}
    </div>
  )
}
