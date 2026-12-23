/** Where a chart's measurements come from: a file or a spreadsheet. */
import { useState } from 'react'
import { categorySheet, openFigure, openXYChart, pasteMeasurements } from '../../editor.js'
import type { Figure } from '../../report.js'
import { Area, Choice, FileField } from '../fields.js'
import { Button, Row, Section, Surface } from './surface.js'
import { reason, type Editable } from './types.js'

export function OpenChart({ onChange, onFigure, title = 'Open chart JSON' }: Pick<Editable, 'onChange'> & { onFigure?: (chart: Figure) => void; title?: string }) {
  const [error, setError] = useState('')
  return (
    <Surface>
      <FileField name={title} accept=".json,application/json" error={error} open={async (file) => {
        try {
          if (file.size > 5_000_000) throw Error('Choose a JSON file up to 5 MB.')
          const raw = await file.text()
          if (onFigure) onFigure(openFigure(raw))
          else onChange(openXYChart(raw))
          setError('')
        } catch (err) {
          setError(reason(err))
        }
      }} />
    </Surface>
  )
}

export function Measurements({ chart, onChange }: Editable) {
  const [target, choose] = useState('sheet')
  const [data, setData] = useState('')
  const [error, setError] = useState('')
  function apply() {
    try {
      onChange(target === 'sheet' ? categorySheet(chart, data) : pasteMeasurements(chart, data, Number(target)))
      setData('')
      setError('')
    } catch (err) {
      setError(reason(err))
    }
  }
  return (
    <Section name="Paste measurements">
      <Choice name="Paste from a spreadsheet" value={target} set={(v) => choose(v!)}
        choices={[['sheet', 'Replace with a category table'], ...chart.series.map((s, i) => [String(i), 'Replace ' + s.name] as const), [String(chart.series.length), 'Add an XY series']]} />
      <Area setting="paste" value={data} set={setData} error={error || undefined} name={
        target === 'sheet'
          ? 'Include headings, category names and numeric columns separated by tabs. Leave missing values blank.'
          : chart.options.categories
            ? 'Zero-based category index and value, without headings.'
            : chart.options.xScale === 'time' ? 'Dates such as 2024-03-05 or 2024-03-05 14:30 in UTC, and Y, without headings. A third column is the Y error.'
            : 'Columns X and Y, without headings. A third column is the Y error. Four columns are X, Y, X error and Y error.'} />
      <Row>
        <Button disabled={!data.trim()} action={apply}>Apply data</Button>
      </Row>
    </Section>
  )
}
