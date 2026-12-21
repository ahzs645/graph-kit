import type { FocusEvent, MouseEvent, ReactNode, RefObject } from 'react'
import type { Extent } from '../facets.js'
import type { XAxis, YAxis } from './Axes.js'

export type TipBody = ReactNode | string[]
export interface Tooltip {
  show(event: MouseEvent | FocusEvent, body: TipBody): void
  showAt(x: number, y: number, body: TipBody): void
  hide(): void
  bind(body: TipBody | (() => TipBody)): {
    onMouseEnter(e: MouseEvent): void
    onMouseMove(e: MouseEvent): void
    onMouseLeave(): void
    onFocus(e: FocusEvent): void
    onBlur(): void
  }
  node: ReactNode
}

/** Bind each renderer once, at module scope. The host retains control of layout,
 * tooltip portals and any domain shared with other plots on the page. */
export interface PlotHost {
  XAxis: typeof XAxis
  YAxis: typeof YAxis
  useDimensions(ref: RefObject<HTMLDivElement | null>): { width: number }
  useTooltip(ref: RefObject<Element | null>): Tooltip
  useGroupDomain(axis: 'x' | 'y', own: Extent | null): { domain: Extent; final: boolean } | null
  useTheme(): unknown
  useFitHeight(): number | null
}
