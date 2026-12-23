import { useCallback, useState } from 'react'

const most = 100, together = 1500
interface Steps<T> { past: T[]; now: T; next: T[]; at: { key?: string; time: number } }

/** Typing in one field is one step. Clicks are a step each. */
function typing() {
  const e = typeof document === 'undefined' ? null : document.activeElement
  if (e instanceof HTMLTextAreaElement) return e.id
  return e instanceof HTMLInputElement && !['checkbox', 'file'].includes(e.type) ? e.id : undefined
}

/** A value with its earlier states, to take changes back one by one. */
export function useHistory<T>(first: T) {
  const [steps, setSteps] = useState<Steps<T>>({ past: [], now: first, next: [], at: { time: 0 } })
  const set = useCallback((now: T) => {
    const key = typing() || undefined, time = Date.now()
    setSteps((s) => {
      if (now === s.now) return s
      const same = key !== undefined && key === s.at.key && time - s.at.time < together
      return { past: same ? s.past : [...s.past, s.now].slice(-most), now, next: [], at: { key, time } }
    })
  }, [])
  const undo = useCallback(() => setSteps((s) => (s.past.length ? { past: s.past.slice(0, -1), now: s.past[s.past.length - 1], next: [s.now, ...s.next], at: { time: 0 } } : s)), [])
  const redo = useCallback(() => setSteps((s) => (s.next.length ? { past: [...s.past, s.now], now: s.next[0], next: s.next.slice(1), at: { time: 0 } } : s)), [])
  return { value: steps.now, set, undo, redo, canUndo: steps.past.length > 0, canRedo: steps.next.length > 0 }
}
