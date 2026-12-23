/** The readings of a figure as a table, a page at a time. */
import { useMemo, useState } from 'react'
import { chartTable } from '../../editor.js'
import { analysisRows, plainText, type Figure, type PlainFigure } from '../../report.js'
import { panelName } from '../GridFields.js'
import { Button, Surface } from './surface.js'

export function ChartTable({ chart }: { chart: Figure }) {
  if (chart.kind !== 'grid') return <PlainTable chart={chart} />
  return (
    <>
      {chart.panels.map((p, i) => (
        <PlainTable key={i} chart={p.figure} name={panelName(p, i)} />
      ))}
    </>
  )
}
function PlainTable({ chart, name }: { chart: PlainFigure; name?: string }) {
  const [page, setPage] = useState(0)
  const { headers, rows } = useMemo(() => {
    if (chart.kind === 'xy' || chart.kind === 'distribution') return chartTable(chart)
    const [columns, ...values] = analysisRows(chart)
    return { headers: columns.map(String), rows: values }
  }, [chart])
  if (!rows.length) return null
  const start = Math.min(page, Math.floor((rows.length - 1) / 50)) * 50
  return (
    <Surface>
      <details>
        <summary>
          {name ? name + ' · ' : ''}Data table · {rows.length} readings
        </summary>
        <div style={{ overflow: 'auto', maxHeight: '22rem' }}>
          <table>
            <caption>{plainText(chart.options.title || 'Visible series')} · original values</caption>
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={i} scope="col">
                    {plainText(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(start, start + 50).map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) =>
                    j === 0 ? (
                      <th key={j} scope="row">
                        {typeof c === 'string' ? plainText(c) : c}
                      </th>
                    ) : (
                      <td key={j}>{typeof c === 'string' ? plainText(c) : c}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 50 && (
          <div className="gk-row">
            <Button disabled={!start} action={() => setPage(start / 50 - 1)}>
              Previous
            </Button>
            <span aria-live="polite">
              {start + 1}–{Math.min(start + 50, rows.length)} of {rows.length}
            </span>
            <Button disabled={start + 50 >= rows.length} action={() => setPage(start / 50 + 1)}>
              Next
            </Button>
          </div>
        )}
      </details>
    </Surface>
  )
}
