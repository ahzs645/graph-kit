import { useLayoutEffect, useRef, type ReactNode } from 'react'

export type Anchor = { x: number; y: number }

/** Everything, including the card, is measured in the unscaled plot's CSS pixels. */
export function placeReadout(width: number, height: number, w: number, h: number, anchor: Anchor, point: Anchor) {
  const pad = 4,
    gap = 11
  const clamp = (n: number, end: number) => Math.max(pad, Math.min(n, end - pad))
  const right = Math.max(anchor.x, point.x) + gap
  const left = Math.min(anchor.x, point.x) - gap - w
  const below = anchor.y + gap
  const above = anchor.y - gap - h
  let top = below + h <= height - pad ? below : above
  let x = right + w <= width - pad ? right : left
  if (x < pad) {
    // On narrow cards neither side may fit. Keep the active dot clear vertically.
    x = anchor.x - w / 2
    const lower = Math.max(anchor.y, point.y) + gap
    const upper = Math.min(anchor.y, point.y) - gap - h
    top =
      lower + h <= height - pad
        ? lower
        : upper >= pad
          ? upper
          : point.y < height / 2
            ? point.y + gap
            : point.y - gap - h
  }
  return { left: clamp(x, width - w), top: clamp(top, height - h) }
}

export function localPointer(
  event: { clientX: number; clientY: number; currentTarget: Element },
  width: number,
  height: number,
): Anchor {
  const rect = event.currentTarget.getBoundingClientRect()
  return {
    x: ((event.clientX - rect.left) * width) / (rect.width || 1),
    y: ((event.clientY - rect.top) * height) / (rect.height || 1),
  }
}

/** Same-bin pointer movement must move the card without rebuilding the chart or live region. */
export function usePointerAnchor() {
  const ref = useRef<{ point?: Anchor; move?: () => void }>({})
  return {
    ref,
    track(point?: Anchor) {
      ref.current.point = point
      ref.current.move?.()
    },
  }
}

export function Readout({
  x,
  y,
  width,
  height,
  tracker,
  children,
}: Anchor & {
  width: number
  height: number
  tracker: ReturnType<typeof usePointerAnchor>['ref']
  children: ReactNode
}) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = el.current!
    let w = 0,
      h = 0
    const move = () => {
      const point = { x, y }
      const p = placeReadout(width, height, w, h, tracker.current.point ?? point, point)
      node.style.transform = 'translate(' + p.left + 'px,' + p.top + 'px)'
    }
    function measure() {
      w = node.offsetWidth
      h = node.offsetHeight
      move()
    }
    measure()
    tracker.current.move = move
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(node)
    return () => {
      observer?.disconnect()
      tracker.current.move = undefined
    }
  }, [width, height, x, y, tracker, children])
  return (
    <div
      ref={el}
      role="tooltip"
      data-gk-overlay=""
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        zIndex: 2,
        pointerEvents: 'none',
        padding: '5px 8px',
        width: 'max-content',
        maxWidth: Math.max(1, width - 8),
        maxHeight: Math.max(1, height - 8),
        overflow: 'hidden',
        boxSizing: 'border-box',
        overflowWrap: 'anywhere',
        whiteSpace: 'normal',
        fontSize: 12,
        lineHeight: 1.4,
        borderRadius: 6,
        border: '1px solid #8887',
        background: 'var(--gk-tooltip-bg, Canvas)',
        color: 'var(--gk-tooltip-fg, CanvasText)',
      }}
    >
      {children}
    </div>
  )
}
