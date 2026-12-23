/** The unit at the end of an axis title: in brackets, or after a comma or a slash. */
export function unitOf(title: string): { name: string; unit: string } {
  const text = title.trim()
  if (/[)\]]$/.test(text)) {
    // The last closing bracket pairs with an opening one, over nested brackets.
    let depth = 0
    for (let i = text.length - 1; i > 0; i--) {
      if (/[)\]]/.test(text[i])) depth++
      else if (/[([]/.test(text[i]) && --depth === 0) return { name: text.slice(0, i).trim(), unit: text.slice(i + 1, -1).trim() }
    }
  }
  const m = /^(.+?)(?:,\s*|\s+\/\s*)([^,/]{1,24})$/.exec(text)
  return m ? { name: m[1].trim(), unit: m[2].trim() } : { name: text, unit: '' }
}
