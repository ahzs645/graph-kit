/** The frame, headings, buttons and lists that every part of the chart editor shares. */
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react'
import { styles } from './styles.js'

const Inside = createContext(false)
/** The styled frame. One inside another adds nothing, so fields can stand alone in a host or within the editor. */
export function Surface({ children, root }: { children: ReactNode; /** The whole editor, laid out by its own width. */ root?: boolean }) {
  if (useContext(Inside)) return <>{children}</>
  return (
    <Inside.Provider value>
      <div className={root ? 'gk-editor gk-root' : 'gk-editor'}>
        <style>{styles}</style>
        {root ? children : <div className="gk-stack">{children}</div>}
      </div>
    </Inside.Provider>
  )
}

export function Button({ children, action, disabled, kind, label, help }: {
  children: ReactNode; action: () => void; disabled?: boolean
  /** 'main' is the one main action of the editor. 'danger' removes something. */
  kind?: 'main' | 'danger' | 'danger apart' | 'apart'
  /** The full name where the text alone would repeat, such as Remove in a list. */
  label?: string
  help?: string
}) {
  const names = { main: 'gk-main', danger: 'gk-danger', 'danger apart': 'gk-danger gk-apart', apart: 'gk-apart' }
  return (
    <button type="button" className={kind && names[kind]} disabled={disabled} aria-label={label} title={help} onClick={action}>
      {children}
    </button>
  )
}

/** Fields under one heading. */
export function Section({ name, children, note, setting }: { name: ReactNode; children: ReactNode; note?: ReactNode; setting?: string }) {
  const id = useId()
  return (
    <div role="group" className="gk-section" aria-labelledby={id} data-setting={setting}>
      <h4 id={id}>{name}</h4>
      {note && <p className="gk-note">{note}</p>}
      {children}
    </div>
  )
}
export const Fields = ({ children }: { children: ReactNode }) => <div className="gk-fields">{children}</div>
export const Row = ({ children }: { children: ReactNode }) => <div className="gk-row">{children}</div>

/** Where the author is sent, such as from a finding of the figure check to the setting that fixes it. */
export interface Jump {
  /** 'whole', or the panel or inset. */
  scope: string
  part: string
  /** The data-setting of the control. */
  setting?: string
  /** The entry of a list to choose first. */
  list?: string
  item?: number
}
export const JumpContext = createContext<Jump | null>(null)

export interface Item { name: ReactNode; color?: string; state?: string }
/** A list with one entry chosen at a time, which is edited in place below it. Give the fields of an entry its number as
 * their key. Its buttons go without, so that the keyboard stays on Move up. */
export function Items({ name, items, children, add, list, onChoose, chosen }: {
  /** The name of the list for screen readers. */
  name: string
  items: readonly Item[]
  children: (at: number, choose: (at: number) => void) => ReactNode
  add?: ReactNode | ((choose: (at: number) => void) => ReactNode)
  list?: string
  /** Given with onChoose where the host of the list keeps the choice. */
  chosen?: number
  onChoose?: (at: number) => void
}) {
  const [own, setOwn] = useState(0)
  const jump = useContext(JumpContext)
  const choose = onChoose ?? setOwn
  useEffect(() => {
    if (jump && list && jump.list === list && jump.item !== undefined) choose(jump.item)
    // A jump is followed once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump])
  const at = Math.min(chosen ?? own, items.length - 1)
  return (
    <>
      {items.length > 0 && (
        <ul className="gk-items" aria-label={name}>
          {items.map((item, i) => (
            <li key={i}>
              <button type="button" aria-current={i === at} onClick={() => choose(i)}>
                {item.color && <i className="gk-swatch" style={{ background: item.color }} />}
                <span>{item.name}</span>
                {item.state && <small>{item.state}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {typeof add === 'function' ? add(choose) : add}
      {at >= 0 && (
        <div className="gk-item">
          {children(at, choose)}
        </div>
      )}
    </>
  )
}
