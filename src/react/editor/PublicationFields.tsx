/** The settings of a printed figure. */
import {
  crossPlot, isCrossPlot, pageSettings, publicationFieldsFor, publicationTarget, publicationValue,
  type Figure, type Publication, type PublicationAspect, type PublicationField, type ReferenceLine,
} from '../../report.js'
import { Button, Surface } from './surface.js'

/** Controls for a figure's printed form, for use beside a host's own chart fields. They come from publicationFields. */
export function PublicationFields<F extends Figure>({ chart, onChange, page: panel }: {
  chart: F
  onChange: (chart: F) => void
  /** Settings of the grid this figure is a panel of. The page's own are left out here and the others are the defaults. */
  page?: Publication
}) {
  const target = publicationTarget(chart)
  const p: Publication = chart.publication ?? {}
  const preset = p.preset ?? 'screen'
  function set(next: Publication, extra: Partial<F> = {}) {
    const { publication: _, ...rest } = { ...chart, ...extra }
    const entries = Object.entries(next).filter(([, v]) => v !== undefined)
    onChange((entries.length ? { ...rest, publication: Object.fromEntries(entries) } : rest) as F)
  }
  const number = (name: string, value: number | undefined, edit: (v: number | undefined) => void, more = {}) => (
    <label>
      {name}
      <input
        type="number"
        step="any"
        placeholder="Auto"
        value={value ?? ''}
        onChange={(e) => edit(e.target.value ? Number(e.target.value) : undefined)}
        {...more}
      />
    </label>
  )
  const pairs = target === 'line' || target === 'scatter' || target === 'panels'

  function control(f: PublicationField) {
    const value = p[f.key]
    const patch = (v: unknown) => set({ ...p, [f.key]: v })
    const own = panel ? (publicationValue(panel, f.key) as string | number | boolean | null) : f.default[preset]
    const name = f.label + (f.unit ? ` (${f.unit})` : '')
    if (f.control === 'number')
      return (
        <div key={f.key} style={{ display: 'contents' }}>
          {number(name, value as number | undefined, patch, {
            min: f.min, max: f.max, title: f.help, placeholder: own === null ? 'Auto' : String(own),
            ...(f.suggestions ? { list: 'gk-' + f.key } : {}),
          })}
          {f.suggestions && (
            <datalist id={'gk-' + f.key}>
              {f.suggestions.map((s) => (
                <option key={s.value} value={s.value} label={s.label} />
              ))}
            </datalist>
          )}
        </div>
      )
    if (f.control === 'text')
      return (
        <label key={f.key} title={f.help}>
          {name}
          <input maxLength={f.maxLength} placeholder={own === null ? '' : String(own)} value={(value as string) ?? ''} onChange={(e) => patch(e.target.value || undefined)} />
        </label>
      )
    if (f.control === 'toggle')
      return (
        <label key={f.key} title={f.help}>
          <span>
            <input type="checkbox" checked={(value ?? own) === true} onChange={(e) => patch(e.target.checked)} /> {name}
          </span>
        </label>
      )
    if (f.control === 'choice')
      return (
        <label key={f.key} title={f.help}>
          {name}
          <select value={(value as string) ?? ''} onChange={(e) => patch(e.target.value || undefined)}>
            <option value="">Default · {f.choices!.find((c) => c.value === own)?.label ?? 'as the chart'}</option>
            {f.choices!.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )
    if (f.control === 'aspect') {
      const aspect = p.aspect ?? { mode: 'free' as const }
      return (
        <div key={f.key} style={{ display: 'contents' }}>
          <label title={f.help}>
            {name}
            <select
              value={aspect.mode}
              onChange={(e) => {
                const mode = e.target.value as PublicationAspect['mode']
                patch(mode === 'free' ? undefined : mode === 'equal' ? { mode } : { mode, ratio: 'ratio' in aspect ? aspect.ratio : 1 })
              }}
            >
              {f.choices!.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {'ratio' in aspect &&
            number(aspect.mode === 'panel' ? 'Width ÷ height' : 'Y unit ÷ X unit', aspect.ratio || undefined, (ratio) => patch({ ...aspect, ratio: ratio ?? 0 }), {
              step: f.step, placeholder: '1.5', ...(aspect.mode === 'panel' ? { min: f.min, max: f.max } : { step: 'any', min: 0 }),
            })}
        </div>
      )
    }
    return null
  }
  const lines = p.referenceLines ?? []
  const setLines = (next: ReferenceLine[]) => set({ ...p, referenceLines: next.length ? next : undefined })
  const fields = publicationFieldsFor(target).filter((f) => !panel || !(pageSettings as readonly string[]).includes(f.key))
  const groups = [
    ['page', 'Page'],
    ['shape', 'Shape'],
    ['axes', 'Frame, ticks and grid'],
    ['style', 'Type, lines and legend'],
  ] as const
  return (
    <Surface>
      <details open={!!chart.publication}>
        <summary>{panel ? 'Shape and style of this panel' : 'Publication figure'}</summary>
        <div className="gk-row">
          {pairs && (
            <Button
              disabled={isCrossPlot(p) || (chart.kind === 'xy' && (chart.options.xScale === 'time' || chart.series.some((v) => v.axis)))}
              action={() => set(crossPlot(p), chart.kind === 'xy' && target === 'line' ? ({ options: { ...chart.options, view: 'scatter', maxGap: undefined, stacked: undefined } } as Partial<F>) : {})}
            >
              1:1 cross plot
            </Button>
          )}
          {!panel && (
            <Button disabled={preset === 'journal'} action={() => set({ ...p, preset: 'journal' })}>
              Journal style
            </Button>
          )}
          <Button disabled={!chart.publication} action={() => set({})}>
            Clear
          </Button>
        </div>
        {groups.filter(([group]) => fields.some((f) => f.group === group && f.control !== 'lines')).map(([group, title]) => (
          <fieldset key={group} style={{ minWidth: 0, border: 0, padding: 0, margin: 0 }}>
            <legend>{title}</legend>
            <div className="gk-row">{fields.filter((f) => f.group === group).map(control)}</div>
          </fieldset>
        ))}
        {pairs && (
          <>
            {lines.map((l, i) => {
              const edit = (v: Partial<ReferenceLine>) => setLines(lines.map((old, j) => (j === i ? { ...old, ...v } : old)))
              return (
                <div className="gk-row" key={i}>
                  {number('Slope', l.slope, (slope) => edit({ slope: slope ?? 0 }))}
                  {number('Intercept', l.intercept, (intercept) => edit({ intercept }), { placeholder: '0' })}
                  <label>
                    Line label
                    <input maxLength={200} value={l.label ?? ''} onChange={(e) => edit({ label: e.target.value || undefined })} />
                  </label>
                  <label>
                    Line style
                    <select value={l.dash ?? '4 3'} onChange={(e) => edit({ dash: e.target.value })}>
                      <option value="">Solid</option>
                      <option value="4 3">Dashed</option>
                      <option value="1 2">Dotted</option>
                    </select>
                  </label>
                  <label>
                    Line colour
                    <input type="color" value={l.color ?? '#000000'} onChange={(e) => edit({ color: e.target.value })} />
                  </label>
                  <Button action={() => setLines(lines.filter((_, j) => j !== i))}>Remove line</Button>
                </div>
              )
            })}
            <Button disabled={lines.length >= 8} action={() => setLines([...lines, { slope: 1 }])}>
              Add a sloped line
            </Button>
          </>
        )}
      </details>
    </Surface>
  )
}
