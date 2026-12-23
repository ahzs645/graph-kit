/** Where a chart's measurements come from: a file or a spreadsheet. */
import { useState } from 'react'
import { categorySheet, openFigure, openXYChart, pasteMeasurements } from '../../editor.js'
import type { Figure } from '../../report.js'
import { Button, Surface } from './surface.js'
import type { Editable } from './types.js'

export function OpenChart({ onChange, onFigure, title = 'Open chart JSON' }: Pick<Editable, 'onChange'> & { onFigure?: (chart: Figure) => void; title?: string }) {
  const [error, setError] = useState('')
  return (
    <Surface>
      <label>
        {title}
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              if (file.size > 5_000_000) throw Error('Choose a JSON file up to 5 MB.')
              const raw = await file.text()
              if (onFigure) onFigure(openFigure(raw))
              else onChange(openXYChart(raw))
              setError('')
            } catch (err) {
              setError(String(err))
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
    </Surface>
  )
}

export function Measurements({ chart, onChange, onFigure }: Editable & { onFigure: (chart: Figure) => void }) {
  const [target, choose] = useState('sheet')
  const [data, setData] = useState('')
  const [error, setError] = useState('')
  function apply() {
    try {
      onChange(target === 'sheet' ? categorySheet(chart, data) : pasteMeasurements(chart, data, Number(target)))
      setData('')
      setError('')
    } catch (err) {
      setError(String(err))
    }
  }
  return (
    <>
      <OpenChart onChange={onChange} onFigure={onFigure} />
      <div className="gk-row">
        <label>
          Paste from a spreadsheet
          <select value={target} onChange={(e) => choose(e.target.value)}>
            <option value="sheet">Replace with a category table</option>
            {chart.series.map((s, i) => (
              <option key={i} value={i}>
                Replace {s.name}
              </option>
            ))}
            <option value={chart.series.length}>Add an XY series</option>
          </select>
        </label>
      </div>
      <label>
        {target === 'sheet'
          ? 'Include headings, category names and numeric columns separated by tabs. Leave missing values blank.'
          : chart.options.categories
            ? 'Zero-based category index and value, without headings.'
            : chart.options.xScale === 'time' ? 'Dates such as 2024-03-05 or 2024-03-05 14:30 in UTC, and Y, without headings. A third column is the Y error.'
            : 'Columns X and Y, without headings. A third column is the Y error. Four columns are X, Y, X error and Y error.'}
        <textarea rows={5} value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <Button disabled={!data.trim()} action={apply}>
        Apply data
      </Button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
