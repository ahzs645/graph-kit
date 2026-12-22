import { guessWidth } from '../labels.js'

const contexts = new Map<string, CanvasRenderingContext2D | null>()
/** A label's width in the page's own font, or a guess where there is no canvas. */
export function textWidth(text: string, fontSize = 10, weight = 400): number {
  if (typeof document === 'undefined') return guessWidth(text, fontSize)
  const font = `${weight} ${fontSize}px ${bodyFont()}`
  let context = contexts.get(font)
  if (context === undefined) {
    context = document.createElement('canvas').getContext('2d')
    if (context) context.font = font
    contexts.set(font, context)
  }
  return context ? context.measureText(text).width + 1 : guessWidth(text, fontSize)
}
let family: string | undefined
const bodyFont = () => (family ??= getComputedStyle(document.body).fontFamily || 'sans-serif')
