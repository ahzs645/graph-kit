/** The first question of a new chart: what kind it is. */
import { useMemo } from 'react'
import { chartExamples } from '../examples.js'
import { renderChartSvg, svgDataUrl, type Figure } from '../report.js'

/** At the journal's nearest column width, so that the first check has nothing to say about it. */
const atWidth = (figure: Figure, widthsMm: readonly number[] = []): Figure => {
  if (!widthsMm.length) return figure
  const now = figure.publication?.widthMm ?? (figure.kind === 'grid' ? 180 : 83)
  const widthMm = widthsMm.reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) ? b : a))
  return { ...figure, publication: { ...figure.publication, widthMm } }
}

export function ChartPicker({ choose, widthsMm }: { choose: (figure: Figure) => void; widthsMm?: readonly number[] }) {
  const examples = useMemo(() => chartExamples().map((e) => ({ ...e, picture: svgDataUrl(renderChartSvg({ ...e.figure, publication: { ...e.figure.publication, widthMm: e.figure.kind === 'grid' ? 170 : 80 } })) })), [])
  return (
    <section aria-label="What kind of chart?">
      <p>
        <strong>What kind of chart?</strong> Each starts with made-up data for you to replace. Or paste measurements below.
      </p>
      <div className="gk-kinds">
        {examples.map((e) => (
          <button key={e.id} type="button" onClick={() => choose(atWidth(e.figure, widthsMm))}>
            <img alt="" src={e.picture} />
            <span>
              <strong>{e.name}</strong>
              <br />
              {e.help}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
