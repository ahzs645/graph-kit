import { useEffect, useRef, type FocusEvent, type RefObject } from 'react'

/** Keep the keyboard near by when a change removes or disables the control it was on, such as Remove, or Move up at the
 * top of a list. The browser would send it back to the start of the page. */
export function useKeptFocus(box: RefObject<HTMLElement | null>, change: unknown) {
  const touched = useRef<{ control: HTMLElement; row: Element | null } | null>(null)
  useEffect(() => {
    const was = touched.current, now = document.activeElement
    if (!was || (now !== document.body && now !== was.control)) return
    if (was.control.isConnected && !was.control.matches(':disabled')) return
    // The next button of the row, but never one that removes something.
    const row = was.row?.isConnected ? [...was.row.querySelectorAll('button')] : [], at = row.indexOf(was.control as HTMLButtonElement)
    const near = [...row.slice(at + 1), ...row.slice(0, Math.max(0, at)).reverse()].find((b) => !b.disabled && !b.classList.contains('gk-danger'))
    ;(near ?? box.current?.querySelector<HTMLElement>('[role=tabpanel]:not([hidden])'))?.focus()
  }, [box, change])
  return (e: FocusEvent) => { touched.current = { control: e.target as HTMLElement, row: e.target.closest('.gk-row') } }
}
