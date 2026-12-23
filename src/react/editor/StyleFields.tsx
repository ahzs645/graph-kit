/** Ready-made and saved styles, and the colours that things keep by name. */
import { useCallback, useEffect, useState } from 'react'
import {
  applyStyle, builtInStyles, loadStyles, mergeNames, openStyle, readNames, safePalettes, styleFile, styleFrom, styleLimits,
  type ChartStyle, type NamedLook, type SavedStyle, type StyleStore,
} from '../../chart-style.js'
import { markerShapes, plainText, type Figure, type MarkerShape } from '../../report.js'
import { Check, Choice, Colour, FileField, Text } from '../fields.js'
import { download } from './ExportFields.js'
import { Button, Fields, Items, Row, Section, Surface } from './surface.js'
import { capital, reason } from './types.js'

/** What the store holds, read again after every change. */
export function useStyles(store?: StyleStore) {
  const [held, hold] = useState<{ styles: SavedStyle[]; names: NamedLook[]; damaged: { id: string; reason: string }[] }>({ styles: [], names: [], damaged: [] })
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    if (!store) return
    try {
      hold(await loadStyles(store))
      setError('')
    } catch (err) {
      setError(reason(err))
    }
  }, [store])
  useEffect(() => {
    void load()
    return store?.watch?.(() => void load())
  }, [load, store])
  /** Change the store, then show what it holds. False when it refused. */
  const change = useCallback(async (action: (store: StyleStore) => Promise<unknown>) => {
    if (!store) return false
    try {
      await action(store)
      await load()
      return true
    } catch (err) {
      setError(reason(err))
      return false
    }
  }, [load, store])
  return { ...held, error, setError, change, store }
}
export type StylesState = ReturnType<typeof useStyles>

export function StyleFields({ figure, change, styles: s, say }: {
  figure: Figure
  change: (figure: Figure) => void
  styles: StylesState
  /** Tells the author what was done. */
  say: (message: string) => void
}) {
  const [chosen, choose] = useState('')
  const [colours, setColours] = useState(true)
  const [name, setName] = useState('')
  const [asked, ask] = useState(false)
  const own = s.styles.find((v) => v.id === chosen), ready = builtInStyles.find((v) => v.id === chosen)
  const style = own?.style ?? ready?.style
  const [newName, rename] = useState<string>()
  const pick = (id = '') => { choose(id); rename(undefined); ask(false) }
  const taken = (text: string, but = '') => s.styles.some((v) => v.id !== but && v.style.name.toLowerCase() === text.trim().toLowerCase())

  const apply = (value: ChartStyle) => {
    try {
      change(applyStyle(figure, value, { names: s.names, colors: colours ? 'all' : 'none' }))
      say(`The chart now has the style “${value.name}”. Undo takes it back.`)
      s.setError('')
    } catch (err) {
      s.setError(reason(err))
    }
  }
  const save = async () => {
    try {
      let id = ''
      const made = styleFrom(figure, name)
      if (await s.change(async (store) => { id = await store.save(made) })) {
        setName('')
        choose(id)
        say(`Saved as “${made.name}”.`)
      }
    } catch (err) {
      s.setError(reason(err))
    }
  }
  const open = async (file: File) => {
    try {
      if (file.size > styleLimits.text) throw Error('Choose a chart style file up to 200 kB.')
      const opened = openStyle(await file.text())
      if (!s.store) return apply(opened)
      let free = opened.name
      for (let i = 2; taken(free); i++) free = `${opened.name.slice(0, styleLimits.name - 5)} (${i})`
      let id = ''
      if (await s.change(async (store) => { id = await store.save({ ...opened, name: free }) })) {
        choose(id)
        say(`Added the style “${free}”. Choose Apply style to use it.`)
      }
    } catch (err) {
      s.setError(reason(err))
    }
  }
  return (
    <Surface>
      <Section name="Chart style" note="Sets size, type, lines and colours. Data, limits, labels and notes stay as they are.">
        <Fields>
          <Choice wide name="Ready-made and saved styles" setting="chartStyle" value={chosen} set={pick}
            choices={[['', 'Choose a style'], ...builtInStyles.map((v) => [v.id, v.style.name] as const), ...s.styles.map((v) => [v.id, `${v.style.name} · saved`] as const)]} />
          <Check wide name="Use its colours too" value={colours} set={(v) => setColours(!!v)} />
        </Fields>
        {style?.note && <p className="gk-note">{style.note}</p>}
        {ready?.guide && (
          <p className="gk-note">
            From the {ready.guide.publisher} guidelines, read on {ready.guide.checked}: {ready.guide.rules.join('. ')}. Our own choice: {ready.guide.defaults.join('. ')}.{' '}
            {ready.guide.urls.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer">{`Guidelines${ready.guide!.urls.length > 1 ? ' ' + (i + 1) : ''}`}</a>).flatMap((v, i) => (i ? [', ', v] : [v]))}
          </p>
        )}
        <Row>
          <Button disabled={!style} action={() => style && apply(style)}>Apply style</Button>
          <Button disabled={!style} help="A small file for another person or computer. It holds no data." action={() => {
            if (!style) return
            const file = styleFile(style, s.names)
            download(file.name, new Blob([file.text], { type: 'application/json' }))
          }}>Save style as a file</Button>
          {own && <Button kind="danger apart" action={() => ask(true)}>Delete style</Button>}
        </Row>
        {own && asked && (
          <div className="gk-notice gk-section">
            <p>Delete “{own.style.name}”? Charts that have this style keep their look.</p>
            <Row>
              <Button kind="danger" action={async () => { if (await s.change((store) => store.remove(own.id))) { say(`Deleted “${own.style.name}”.`); pick() } }}>Yes, delete it</Button>
              <Button action={() => ask(false)}>Keep it</Button>
            </Row>
          </div>
        )}
        {own && (
          <>
            <Text name="Name of this style" value={newName ?? own.style.name} maxLength={styleLimits.name} set={(v = '') => rename(v)} />
            <Row>
              <Button disabled={!newName?.trim() || newName.trim() === own.style.name || taken(newName, own.id)} action={async () => { if (await s.change((store) => store.save({ ...own.style, name: newName!.trim() }, own.id))) { say(`Renamed to “${newName!.trim()}”.`); rename(undefined) } }}>Rename</Button>
              <Button help="Keeps the name and takes the look of the chart as it is now" action={async () => {
                if (await s.change((store) => store.save({ ...own.style, publication: styleFrom(figure, own.style.name).publication, names: mergeNames(styleFrom(figure, own.style.name).names, own.style.names) }, own.id))) say(`“${own.style.name}” now has the look of this chart.`)
              }}>Update from this chart</Button>
            </Row>
          </>
        )}
      </Section>
      {s.store && (
        <Section name="Save this look" note="Keeps the size, type, lines and the colour of each name, for any chart in any paper.">
          <Text name="Name of the new style" value={name} maxLength={styleLimits.name} set={(v = '') => setName(v)} />
          {taken(name) && <p className="gk-note">There is a saved style of this name. Choose it above to update it.</p>}
          <Row><Button disabled={!name.trim() || taken(name)} action={save}>Save style</Button></Row>
        </Section>
      )}
      <Section name="Chart style file" note={s.store ? undefined : 'Its style is applied at once.'}><FileField name="Open a chart style file" accept=".json,application/json" open={open} /></Section>
      {s.damaged.length > 0 && (
        <div className="gk-notice gk-section">
          {s.damaged.map((d) => (
            <div key={d.id} className="gk-row">
              <p>{d.id === 'names' ? 'The colours by name' : 'One saved style'} cannot be read: {d.reason}.</p>
              {d.id !== 'names' && <Button kind="danger" label={`Delete the damaged style ${d.id}`} action={() => s.change((store) => store.remove(d.id))}>Delete it</Button>}
            </div>
          ))}
        </div>
      )}
      {s.error && <p role="alert">{s.error}</p>}
      {s.store && <NamedColours figure={figure} change={change} styles={s} say={say} />}
    </Surface>
  )
}

/** Colours that a site or a method keeps in every chart. */
function NamedColours({ figure, change, styles: s, say }: { figure: Figure; change: (figure: Figure) => void; styles: StylesState; say: (message: string) => void }) {
  const [draft, setDraft] = useState<NamedLook[]>()
  const list = draft ?? s.names
  let wrong = ''
  try {
    readNames(list)
  } catch (err) {
    wrong = reason(err)
  }
  const usual = (i: number) => safePalettes[0].colors[i % safePalettes[0].colors.length]
  const edit = (i: number, patch: Partial<NamedLook>) => setDraft(list.map((v, j) => (i === j ? Object.fromEntries(Object.entries({ ...v, ...patch }).filter(([, w]) => w !== undefined)) as unknown as NamedLook : v)))
  let here: NamedLook[] = []
  try {
    here = styleFrom(figure, 'x').names ?? []
  } catch {
    // The chart is wrong for a moment, so it has no names to offer.
  }
  const fresh = mergeNames(list, here).length - list.length
  return (
    <Section name="Colours by name" note="A site or a method keeps its colour in every chart, whatever the style. They are used when a style is applied.">
      <Items name="Colours by name" items={list.map((v) => ({ name: plainText(v.name) || 'No name', color: v.color, ...(v.marker ? { state: capital(v.marker) } : {}) }))}
        add={(choose) => (
          <Row>
            <Button disabled={list.length >= styleLimits.names} action={() => { setDraft([...list, { name: '', color: usual(list.length) }]); choose(list.length) }}>Add a name</Button>
            <Button disabled={!fresh} help="Adds the names in this chart with the colours they have now" action={() => setDraft(mergeNames(list, here))}>Take from this chart</Button>
          </Row>
        )}>
        {(i) => (
          <>
            <Fields key={i}>
              <Text name="Series, group or category" value={list[i].name} set={(name = '') => edit(i, { name })} />
              <Colour name="Its colour" value={list[i].color} usual={usual(i)} set={(color) => edit(i, { color })} />
              <Choice<MarkerShape> name="Its marker" value={list[i].marker} set={(marker) => edit(i, { marker, ...(marker ? {} : { open: undefined }) })} choices={[['', 'Any'], ...markerShapes.map((v) => [v, capital(v)] as const)]} />
            </Fields>
            <Row><Button kind="danger apart" action={() => setDraft(list.filter((_, j) => j !== i))}>Remove name</Button></Row>
          </>
        )}
      </Items>
      {draft && (
        <>
          {wrong && <p className="gk-note">{wrong}.</p>}
          <Row>
            <Button disabled={!!wrong} action={async () => { if (await s.change((store) => store.saveNames(readNames(draft)))) { setDraft(undefined); say('Saved the colours by name.') } }}>Save colours</Button>
            <Button action={() => setDraft(undefined)}>Discard</Button>
          </Row>
        </>
      )}
      {!draft && list.length > 0 && (
        <Row>
          <Button help="Changes only the series and groups that are in the list" action={() => {
            const bare: ChartStyle = { kind: 'graph-kit-style', version: 1, name: 'x', publication: {} }
            const { publication: _p, ...painted } = applyStyle(figure, bare, { names: s.names, colors: 'names' })
            change({ ...painted, ...(figure.publication ? { publication: figure.publication } : {}) } as Figure)
            say('The names in the list have their colours in this chart.')
          }}>Use them in this chart</Button>
        </Row>
      )}
    </Section>
  )
}
