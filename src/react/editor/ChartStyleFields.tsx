/** The axes, labels, lines and size of a line, scatter or bar chart. */
import { publicationFor, type XYChart } from '../../report.js'
import { Check, Colour, Dash, Num, Position } from '../fields.js'
import { ScaleFields, ShadeFields } from '../LayerFields.js'
import { Button, Surface } from './surface.js'
import type { Editable } from './types.js'

type Options = XYChart['options']
export function ChartStyleFields({ chart, onChange }: Editable) {
  const o = chart.options
  function change(patch: Partial<Options>) {
    const options = { ...o, ...patch }
    for (const key of Object.keys(options) as (keyof Options)[]) if (options[key] === undefined) delete options[key]
    // A setting such as equal axes does not survive a change to bars.
    const publication = chart.publication && publicationFor(options.view, chart.publication)
    const series = options.view === 'scatter' || options.view === chart.options.view ? chart.series
      : chart.series.map((s) => {
        const { fit, density, colorValues, agreement, ...rest } = s
        if (options.view === 'line') return s.draw === 'points' ? s : s.draw === 'both' && colorValues ? { ...rest, colorValues } : rest
        // Bars keep nothing that belongs to points and lines.
        const { draw: _d, order: _o, lineWidthPt: _w, markerSizePt: _m, labels: _l, band: _b, axis: _a, opacity: _p, ...bar } = rest
        return bar
      })
    onChange({ ...chart, series, options, ...(publication ? { publication } : {}) })
  }
  const numeric = (key: keyof Options, name: string, min?: number, max?: number) => (
    <label>
      {name}
      <input
        type="number"
        step="any"
        min={min}
        max={max}
        placeholder="Auto"
        value={String(o[key] ?? '')}
        onChange={(e) => change({ [key]: e.target.value ? Number(e.target.value) : undefined })}
      />
    </label>
  )
  const flag = (key: 'horizontal' | 'stacked' | 'dataLabels' | 'grid', name: string) => (
    <label>
      <span>
        <input type="checkbox" checked={!!o[key]} onChange={(e) => change({ [key]: e.target.checked || undefined })} />{' '}
        {name}
      </span>
    </label>
  )
  const time = o.xScale === 'time', start = chart.series[0]?.points[0]?.[0] ?? 0
  return (
    <Surface>
      <div className="gk-row">
        <label>
          View
          <select
            value={o.view}
            disabled={!!o.categories}
            onChange={(e) => {
              const view = e.target.value as Options['view']
              change({
                view, horizontal: undefined, stacked: undefined, dataLabels: undefined, maxGap: undefined,
                ...(view === 'bar' ? { xScale: o.xScale === 'time' ? 'time' : undefined, yScale: undefined, nonPositive: undefined, y2Label: undefined, y2Min: undefined, y2Max: undefined, y2Scale: undefined } : {}),
              })
            }}
          >
            <option value="line">Line</option>
            <option value="scatter">Scatter</option>
            <option value="bar">Bars</option>
          </select>
        </label>
        <label>
          Legend
          <select value={o.legend} onChange={(e) => change({ legend: e.target.value as Options['legend'] })}>
            <option value="bottom">Bottom</option>
            <option value="right">Right</option>
            <option value="none">None</option>
          </select>
        </label>
        <label>
          Values
          <select
            value={o.yFormat ?? 'number'}
            onChange={(e) => change({ yFormat: e.target.value as Options['yFormat'] })}
          >
            <option value="number">Number</option>
            <option value="percent">Percent (25 = 25%)</option>
            <option value="currency">CAD</option>
          </select>
        </label>
      </div>
      <div className="gk-row">
        {flag('grid', 'Grid')}
        {o.view === 'bar' && (
          <>
            {flag('horizontal', 'Horizontal')}
            {flag('stacked', 'Stacked')}
            {flag('dataLabels', 'Data labels')}
          </>
        )}
      </div>
      <div className="gk-row">
        {(['title', 'description'] as const).map((key, i) => (
          <label key={key}>
            {i ? 'Accessible description' : 'Title'}
            <input
              maxLength={200}
              value={o[key] ?? ''}
              onChange={(e) => change({ [key]: e.target.value || undefined })}
            />
          </label>
        ))}
      </div>
      <div className="gk-row">
        {(['xLabel', 'yLabel'] as const).map((key, i) => (
          <label key={key}>
            {i ? 'Y' : 'X'} axis title
            <input
              maxLength={200}
              value={o[key] ?? ''}
              onChange={(e) => change({ [key]: e.target.value || undefined })}
            />
          </label>
        ))}
      </div>
      <p>Write _{"{2.5}"} for a subscript, ^{"{-3}"} for a superscript and *{"{x}"} for italics in any label.</p>
      <details>
        <summary>Axes, intervals and reference lines</summary>
        <ScaleFields chart={chart} change={onChange} />
        {!o.categories && (
          <div className="gk-row">
            <Position name="X minimum" time={time} value={o.xMin} set={(xMin) => change({ xMin })} />
            <Position name="X maximum" time={time} value={o.xMax} set={(xMax) => change({ xMax })} />
            {!o.xTicks && !o.xScale && numeric('xStep', 'X interval', 0)}
          </div>
        )}
        <div className="gk-row">
          {numeric('yMin', 'Y minimum')}
          {numeric('yMax', 'Y maximum')}
          {!o.yTicks && !o.yScale && numeric('yStep', 'Y interval', 0)}
        </div>
        {o.view === 'line' && (
          <div className="gk-row">
            {!o.stacked && (time
              ? <Num name="Break line for gaps above (days)" value={o.maxGap && o.maxGap / 864e5} min={0} set={(v) => change({ maxGap: v ? v * 864e5 : undefined })} />
              : numeric('maxGap', 'Break line for X gaps above', 0))}
            {!o.yScale && (
              <Check name="Stack the series as areas" value={o.stacked} set={(stacked) => change({ stacked, ...(stacked ? { maxGap: undefined } : {}) })} />
            )}
          </div>
        )}
        {(['xTicks', 'yTicks'] as const).map((key, i) => {
          const entries = o[key] ?? []
          if (i ? o.yStep : o.categories || o.xStep) return null
          const axis = i ? 'Y' : 'X'
          return (
            <details key={key}>
              <summary>{axis} tick labels</summary>
              {entries.map((t, j) => (
                <div className="gk-row" key={j}>
                  <Position name="Position" time={time && !i} value={t.value} set={(v) => change({ [key]: entries.map((p, k) => (j === k ? { ...p, value: v ?? 0 } : p)) })} />
                  <label>
                    Tick label
                    <input
                      value={t.label}
                      maxLength={200}
                      onChange={(e) =>
                        change({ [key]: entries.map((p, k) => (j === k ? { ...p, label: e.target.value } : p)) })
                      }
                    />
                  </label>
                  <Button
                    action={() => change({ [key]: entries.length > 1 ? entries.filter((_, k) => k !== j) : undefined })}
                  >
                    Remove tick
                  </Button>
                </div>
              ))}
              <Button
                disabled={entries.length >= 101}
                action={() => change({ [key]: [...entries, { value: time && !i ? (entries.at(-1)?.value ?? start - 864e5) + 864e5 : (entries.at(-1)?.value ?? -1) + 1, label: '' }] })}
              >
                Add {axis} tick
              </Button>
            </details>
          )
        })}
        {o.annotations?.map((a, i) => (
          <div className="gk-row" key={i}>
            <label>
              Axis
              <select
                value={a.axis}
                onChange={(e) =>
                  change({
                    annotations: o.annotations?.map((v, j) =>
                      j === i ? { ...v, axis: e.target.value as 'x' | 'y', ...(time ? { value: e.target.value === 'x' ? start : 0 } : {}) } : v,
                    ),
                  })
                }
              >
                <option value="y">Y</option>
                <option value="x">X</option>
              </select>
            </label>
            <Position name="Position" time={time && a.axis === 'x'} value={a.value} set={(value = 0) => change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, value } : v)) })} />
            <label>
              Annotation
              <input
                maxLength={200}
                value={a.label}
                onChange={(e) =>
                  change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, label: e.target.value } : v)) })
                }
              />
            </label>
            <Dash value={a.dash} usual="4 3" set={(dash) => change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, dash } : v)) })} />
            <Colour name="Line colour" value={a.color} usual={o.axisColor ?? '#000000'} set={(color) => change({ annotations: o.annotations?.map((v, j) => (j === i ? { ...v, color } : v)) })} />
            <Button action={() => change({ annotations: o.annotations?.filter((_, j) => j !== i) })}>
              Remove line
            </Button>
          </div>
        ))}
        <Button
          disabled={(o.annotations?.length ?? 0) >= 16}
          action={() =>
            change({ annotations: [...(o.annotations ?? []), { axis: 'y', value: 0, label: 'Reference' }] })
          }
        >
          Add reference line
        </Button>
        <ShadeFields options={o} start={start} change={change} />
      </details>
      <details>
        <summary>Size and typography</summary>
        <div className="gk-row">
          <label>
            Size preset
            <select
              value={o.width + 'x' + o.height}
              onChange={(e) => {
                const [width, height] = e.target.value.split('x').map(Number)
                if (width && height) change({ width, height })
              }}
            >
              <option value="">Custom</option>
              {['900x480', '720x460', '600x380', '900x640', '640x640'].map((v) => (
                <option key={v} value={v}>
                  {v.replace('x', ' × ')}
                </option>
              ))}
            </select>
          </label>
          {numeric('width', 'Width', 320, 2400)}
          {numeric('height', 'Height', 200, 1800)}
        </div>
        <div className="gk-row">
          {numeric('axisTitleSize', 'Axis title size', 9, 28)}
          {numeric('tickLabelSize', 'Tick size', 9, 28)}
          <label>
            Axis colour
            <input
              type="color"
              value={o.axisColor ?? '#000000'}
              onChange={(e) => change({ axisColor: e.target.value })}
            />
          </label>
          <Button action={() => change({ axisColor: undefined, axisTitleSize: undefined, tickLabelSize: undefined })}>
            Use defaults
          </Button>
        </div>
      </details>
    </Surface>
  )
}
