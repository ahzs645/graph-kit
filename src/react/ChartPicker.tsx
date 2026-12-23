/** The first question of a new chart: what kind it is. */
import { useMemo } from 'react'
import { chartExamples } from '../examples.js'
import { renderChartSvg, svgDataUrl, type Figure } from '../report.js'

export function ChartPicker({ choose }: { choose: (figure: Figure) => void }) {
  const examples = useMemo(() => chartExamples().map((e) => ({ ...e, picture: svgDataUrl(renderChartSvg({ ...e.figure, publication: { ...e.figure.publication, widthMm: e.figure.kind === 'grid' ? 170 : 80 } })) })), [])
  return (
    <section aria-label="What kind of chart?">
      <p>
        <strong>What kind of chart?</strong> Each starts with made-up data for you to replace. Or paste measurements below.
      </p>
      <div className="gk-kinds">
        {examples.map((e) => (
          <button key={e.id} type="button" onClick={() => choose(e.figure)}>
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
