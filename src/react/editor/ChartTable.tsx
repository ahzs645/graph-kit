/** The readings of a figure as a table, a page at a time. */
import { useMemo, useState } from 'react'
import { chartTable } from '../../editor.js'
import { analysisRows, plainText, type Figure, type PlainFigure } from '../../report.js'
import { panelName } from '../GridFields.js'
import { Button, Row, Section, Surface } from './surface.js'

export function ChartTable({ chart }: { chart: Figure }) {
  if (chart.kind !== 'grid') return <Surface><PlainTable chart={chart} /></Surface>
  return (
    <Surface>
      {chart.panels.map((p, i) => (
        <PlainTable key={i} chart={p.figure} name={panelName(p, i)} />
      ))}
    </Surface>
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
  const title = `${name ? name + ' · ' : ''}Data table · ${rows.length} readings`
  const cell = (c: unknown) => (typeof c === 'string' ? plainText(c) : (c as number))
  return (
    <Section name={title}>
      <div className="gk-table" tabIndex={0} role="region" aria-label={title}>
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
                {r.map((c, j) => (j === 0 ? <th key={j} scope="row">{cell(c)}</th> : <td key={j}>{cell(c)}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 50 && (
        <Row>
          <Button disabled={!start} action={() => setPage(start / 50 - 1)}>Previous</Button>
          <span aria-live="polite">
            {start + 1}–{Math.min(start + 50, rows.length)} of {rows.length}
          </span>
          <Button disabled={start + 50 >= rows.length} action={() => setPage(start / 50 + 1)}>Next</Button>
        </Row>
      )}
    </Section>
  )
}
