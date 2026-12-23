/** The settings beside the drawing: what they are for, their parts, and the part that is shown. */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { hasExampleData } from '../../examples.js'
import type { Figure, PlainFigure, Publication } from '../../report.js'
import { Choice } from '../fields.js'
import { panelName } from '../GridFields.js'
import { useKeptFocus } from './focus.js'
import { changeInsetChart } from './InsetFields.js'
import { figureParts, type PartsOf } from './parts.js'
import { JumpContext, type Jump } from './surface.js'
import { TabPanel, Tabs, type Part } from './Tabs.js'
import { drop } from './types.js'

/** A figure that can be edited on its own: the whole, a panel of a grid, or an inset. */
interface Scope {
  key: string
  name: string
  figure: Figure
  change: (figure: Figure) => void
  page?: Publication
  inset?: boolean
}
function scopesOf(figure: Figure, change: (figure: Figure) => void, page?: Publication, inset?: boolean): Scope[] {
  const within = (f: Figure, edit: (figure: Figure) => void, key: string, name: string): Scope[] =>
    f.kind === 'xy' && f.options.inset ? [{ key, name, inset: true, figure: f.options.inset.chart, page: f.publication ?? {}, change: (next) => changeInsetChart({ chart: f, change: edit }, next) }] : []
  if (figure.kind !== 'grid') return [{ key: 'whole', name: 'The chart', figure, change, page, inset }, ...within(figure, change, 'inset', 'Chart in the inset')]
  return [
    { key: 'whole', name: 'The whole figure', figure, change },
    ...figure.panels.flatMap((panel, i) => {
      const edit = (next: Figure) => change({ ...figure, panels: figure.panels.map((v, j) => (i === j ? drop({ ...v, figure: next as PlainFigure }) : v)) })
      return [
        { key: 'panel' + i, name: panelName(panel, i), figure: panel.figure as Figure, change: edit, page: figure.publication ?? {} },
        ...within(panel.figure, edit, `panel${i}-inset`, `Inset of panel ${i + 1}`),
      ]
    }),
  ]
}
const isBlank = (f: Figure) => f.kind === 'xy' && !f.series.length
/** Data where there is none of the author's own yet, and otherwise what the figure is made of. */
const firstPart = (f: Figure) => (isBlank(f) || hasExampleData(f) ? 'data' : { xy: 'series', grid: 'panels', panels: 'panels', box: 'boxes', histogram: 'axes', distribution: 'axes', matrix: 'labels', radar: 'labels' }[f.kind])

/** Which settings are in view. */
export function useSettings(figure: Figure) {
  const [scope, setScope] = useState('whole')
  const [part, setPart] = useState<string>(() => firstPart(figure))
  const [panel, setPanel] = useState(0)
  const [inner, setInner] = useState('')
  const [jump, setJump] = useState<Jump | null>(null)
  const show = useCallback((key: string) => {
    setScope(key)
    if (key === 'whole') return
    setInner(key)
    const at = /^panel(\d+)/.exec(key)
    if (at) setPanel(Number(at[1]))
  }, [])
  /** Show a setting and put the keyboard there. */
  const go = useCallback((to: Jump) => {
    show(to.scope)
    setPart(to.part)
    setJump(to)
  }, [show])
  return { scope, show, part, setPart, panel, setPanel, inner, jump, setJump, go }
}
export type SettingsState = ReturnType<typeof useSettings>

export function Settings({ state, figure, change, page, inset, extra = [], readings, wrap, looks, ...own }: Pick<PartsOf, 'figure' | 'change' | 'palette' | 'page' | 'inset' | 'charts' | 'readings' | 'wrap' | 'looks'> & {
  state: SettingsState
  /** Parts that belong to the figure as a whole, such as the check. */
  extra?: Part[]
}) {
  const base = useId(), box = useRef<HTMLDivElement>(null)
  const { part, setPart, go, jump, setJump, panel, setPanel } = state
  const scopes = scopesOf(figure, change, page, inset)
  const at = scopes.find((s) => s.key === state.scope) ?? scopes[0]
  // The figure stays in the page behind its panel or inset, so that nothing half typed is lost.
  const inner = scopes.find((s) => s.key === state.inner) ?? scopes[1]
  const partsOf = (s: Scope) => figureParts({
    ...own, figure: s.figure, change: s.change, page: s.page, inset: s.inset,
    ...(s.key === 'whole' ? { readings, wrap, looks } : { readings: s === at && part === 'data' ? s.figure : undefined }),
    panel, choosePanel: setPanel,
    open: (to, first) => {
      const key = to === 'inset' ? (s.key === 'whole' ? 'inset' : s.key + '-inset') : 'panel' + to
      const next = to === 'inset' ? 'series' : first ?? firstPart(figure.kind === 'grid' ? figure.panels[to]?.figure ?? figure : figure)
      go({ scope: key, part: next })
    },
  })
  const sets = [scopes[0], ...(inner ? [inner] : [])].map((s) => ({ scope: s, parts: partsOf(s) }))
  const tabs = [...sets.find((s) => s.scope === at)!.parts, ...extra]
  const shown = tabs.some((p) => p.id === part) ? part : tabs.some((p) => p.id === firstPart(at.figure)) ? firstPart(at.figure) : tabs[0].id
  const baseOf = (s: Scope, p: Part) => (extra.includes(p) ? base : base + s.key)

  useEffect(() => {
    if (!jump) return
    // A list on the way there chooses its entry first.
    const frame = requestAnimationFrame(() => {
      const panel = box.current?.querySelector<HTMLElement>('[role=tabpanel]:not([hidden])')
      const field = jump.setting ? panel?.querySelector(`[data-setting="${jump.setting}"]`) : undefined
      const control = field?.querySelector<HTMLElement>('input,select,textarea,button') ?? panel
      control?.focus()
      setJump(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, setJump])
  const keep = useKeptFocus(box, figure)

  return (
    <div ref={box} className="gk-stack" onFocus={keep}>
      {scopes.length > 1 && <Choice name="Settings for" value={at.key} set={(key) => state.show(key!)} choices={scopes.map((s) => [s.key, s.name] as const)} />}
      <Tabs label={at.key === 'whole' ? 'Settings' : `Settings of ${at.name}`} parts={tabs} at={shown} choose={setPart} idOf={(p) => baseOf(at, p)} />
      {sets.map(({ scope, parts }) => (
        <JumpContext.Provider key={scope.key} value={scope === at ? jump : null}>
          {parts.map((p) => <TabPanel key={p.id} base={baseOf(scope, p)} part={p} named={scope === at} shown={scope === at && p.id === shown} />)}
        </JumpContext.Provider>
      ))}
      {extra.map((p) => <TabPanel key={p.id} base={base} part={p} shown={p.id === shown} />)}
    </div>
  )
}
