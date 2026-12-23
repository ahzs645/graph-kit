/** Markup for labels: _{2.5} lowers, ^{-3} raises and *{x} slants. Braces are required, so an ordinary label
 * with an underscore, a caret or an asterisk stays as it is. A backslash before the mark keeps it as text. */
export interface Run {
  text: string
  /** 1 raised, -1 lowered. */
  shift: 0 | 1 | -1
  italic?: boolean
}
const mark = /[_^*]\{/
export const isRich = (value: string) => mark.test(value)

/** Type size of a raised or lowered run, and how far its baseline moves, relative to the label. */
export const scriptSize = 0.72
export const lift = (run: Run) => (run.shift === 1 ? -0.36 : run.shift === -1 ? 0.18 : 0)

const upper = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ', lower = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎', plain = '0123456789+−=()ni'
const character = (c: string): Run => {
  const up = upper.indexOf(c), down = lower.indexOf(c)
  return up >= 0 ? { text: plain[up], shift: 1 } : down >= 0 ? { text: plain[down], shift: -1 } : { text: c, shift: 0 }
}

/** Split a label into runs. With `scripts`, the characters ⁻³ and ₂ are drawn in the same way as the markup,
 * which needs only ordinary digits from the typeface. */
export function runsOf(value: string, scripts = false): Run[] {
  const runs: Run[] = []
  const add = (run: Run) => {
    const last = runs[runs.length - 1]
    if (last && last.shift === run.shift && !last.italic === !run.italic) last.text += run.text
    else if (run.text) runs.push({ ...run })
  }
  const read = (text: string, shift: Run['shift'], italic: boolean) => {
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\\' && mark.test(text.slice(i + 1, i + 3))) {
        add({ text: text.slice(i + 1, i + 3), shift, italic })
        i += 2
        continue
      }
      if (mark.test(text.slice(i, i + 2))) {
        let depth = 1, end = i + 2
        for (; end < text.length && depth; end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0
        if (!depth) {
          const inside = text.slice(i + 2, end - 1), kind = text[i]
          // Scripts of scripts stay on the first level.
          read(inside, shift || (kind === '^' ? 1 : kind === '_' ? -1 : 0), italic || kind === '*')
          i = end - 1
          continue
        }
      }
      const run = scripts && !shift ? character(text[i]) : { text: text[i], shift }
      // A hyphen before a number in a script is a minus sign.
      if (run.shift && run.text === '-' && /[\d.]/.test(text[i + 1] ?? '')) run.text = '−'
      add({ ...run, italic })
    }
  }
  read(value, 0, false)
  return runs
}

/** The label in plain characters for titles, tables and screen readers: ⁻³ where each character exists, else as is. */
export function plainText(value: string): string {
  if (!isRich(value)) return value
  return runsOf(value)
    .map(({ text, shift }) => {
      if (!shift) return text
      const to = shift === 1 ? upper : lower
      const swapped = [...text].map((c) => to[plain.indexOf(c)])
      return swapped.every(Boolean) ? swapped.join('') : text
    })
    .join('')
}

/** Content of an SVG text element at a type size. */
export function spans(runs: readonly Run[], size: number, escape: (s: string) => string): string {
  const place = (n: number) => String(Math.round(n * 100) / 100)
  let at = 0
  return runs
    .map((run) => {
      const to = lift(run) * size, dy = to - at
      at = to
      const attributes = (dy ? ` dy="${place(dy)}"` : '') + (run.shift ? ` font-size="${place(size * scriptSize)}"` : '') + (run.italic ? ' font-style="italic"' : '')
      return attributes ? `<tspan${attributes}>${escape(run.text)}</tspan>` : escape(run.text)
    })
    .join('')
}
