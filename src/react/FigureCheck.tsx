/** The list of a figure's problems, kept up to date while it is edited. */
import { useDeferredValue, useMemo, useState } from 'react'
import { checkFigure, type CheckOptions, type Figure, type Finding } from '../report.js'
import { fixOf } from './editor/fixes.js'
import { Button, Fields, Section, type Jump } from './editor/surface.js'
import { reason } from './editor/types.js'
import { Num } from './fields.js'

export interface CheckState {
  found: Finding[]
  error?: string
  problems: number
  /** '1 problem, 2 to consider', or empty. */
  count: string
  options?: CheckOptions
  minFontPt?: number
  minLinePt?: number
  setFont: (v?: number) => void
  setLine: (v?: number) => void
}
/** The findings of a figure, with the limits the author sets beside the list. */
export function useFigureCheck(figure: Figure | undefined, options?: CheckOptions): CheckState {
  const [minFontPt, setFont] = useState<number | undefined>()
  const [minLinePt, setLine] = useState<number | undefined>()
  // Typing comes first, and the check follows.
  const shown = useDeferredValue(figure)
  const { found, error } = useMemo((): { found: Finding[]; error?: string } => {
    if (!shown) return { found: [] }
    try {
      return { found: checkFigure(shown, { ...options, minFontPt: minFontPt ?? options?.minFontPt, minLinePt: minLinePt ?? options?.minLinePt }) }
    } catch (err) {
      return { found: [], error: reason(err) }
    }
  }, [shown, options, minFontPt, minLinePt])
  const problems = found.filter((f) => f.level === 'problem').length, advice = found.length - problems
  const count = [problems && `${problems} ${problems > 1 ? 'problems' : 'problem'}`, advice && `${advice} to consider`].filter(Boolean).join(', ')
  return { found, error, problems, count, options, minFontPt, minLinePt, setFont, setLine }
}

export function CheckList({ figure, check, go }: { figure: Figure; check: CheckState; /** Opens the setting that answers a finding. */ go?: (jump: Jump) => void }) {
  const { found, error, count, options } = check
  return (
    <>
      <Section name={`Figure check · ${error ? 'not possible' : count || 'nothing found'}`}>
        {error && <p role="status">{error}</p>}
        {!!found.length && (
          <ul className="gk-findings">
            {found.map((f, i) => {
              const fix = go && fixOf(f, figure)
              return (
                <li key={i} data-level={f.level}>
                  <p>
                    <strong>{f.level === 'problem' ? 'Problem' : 'Consider'}</strong>
                    {f.panel ? ' · ' + f.panel : ''} · {f.message}
                  </p>
                  {fix && <Button label={`Go to ${fix.name}${f.panel ? ' of ' + f.panel : ''}`} action={() => go(fix.jump)}>Go to {fix.name}</Button>}
                </li>
              )
            })}
          </ul>
        )}
        {!error && !found.length && <p>No small text, thin lines, overlaps, missing titles or units, or colours that are hard to tell apart.</p>}
      </Section>
      <Section name="Limits of the check">
        <Fields>
          <Num name="Smallest text (pt)" value={check.minFontPt} set={check.setFont} placeholder={String(options?.minFontPt ?? 6)} min={1} max={24} step={0.5} />
          <Num name="Thinnest line (pt)" value={check.minLinePt} set={check.setLine} placeholder={String(options?.minLinePt ?? 0.5)} min={0.1} max={6} step={0.05} />
        </Fields>
      </Section>
    </>
  )
}
/** The check on its own, for a host with its own editor. */
export function FigureCheck({ figure, options }: { figure: Figure; options?: CheckOptions }) {
  return <CheckList figure={figure} check={useFigureCheck(figure, options)} />
}
