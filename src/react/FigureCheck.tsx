/** The list of a figure's problems, kept up to date while it is edited. */
import { useDeferredValue, useMemo, useState } from 'react'
import { checkFigure, type CheckOptions, type Figure } from '../report.js'
import { Num } from './fields.js'

export function FigureCheck({ figure, options }: { figure: Figure; options?: CheckOptions }) {
  const [minFontPt, setFont] = useState<number | undefined>()
  const [minLinePt, setLine] = useState<number | undefined>()
  // Typing comes first, and the check follows.
  const shown = useDeferredValue(figure)
  const { found, error } = useMemo(() => {
    try {
      return { found: checkFigure(shown, { ...options, minFontPt: minFontPt ?? options?.minFontPt, minLinePt: minLinePt ?? options?.minLinePt }) }
    } catch (err) {
      return { found: [], error: String(err) }
    }
  }, [shown, options, minFontPt, minLinePt])
  const problems = found.filter((f) => f.level === 'problem').length, advice = found.length - problems
  const count = [problems && `${problems} ${problems > 1 ? 'problems' : 'problem'}`, advice && `${advice} to consider`].filter(Boolean).join(', ')
  return (
    <details>
      <summary>Figure check · {error ? 'not possible' : count || 'nothing found'}</summary>
      {error && <p role="status">{error}</p>}
      {!!found.length && (
        <ul>
          {found.map((f, i) => (
            <li key={i}>
              <strong>{f.level === 'problem' ? 'Problem' : 'Consider'}</strong>
              {f.panel ? ' · ' + f.panel : ''} · {f.message}
            </li>
          ))}
        </ul>
      )}
      {!error && !found.length && <p>No small text, thin lines, overlaps, missing titles or units, or colours that are hard to tell apart.</p>}
      <div className="gk-row">
        <Num name="Smallest text (pt)" value={minFontPt} set={setFont} placeholder={String(options?.minFontPt ?? 6)} min={1} max={24} step={0.5} />
        <Num name="Thinnest line (pt)" value={minLinePt} set={setLine} placeholder={String(options?.minLinePt ?? 0.5)} min={0.1} max={6} step={0.05} />
      </div>
    </details>
  )
}
