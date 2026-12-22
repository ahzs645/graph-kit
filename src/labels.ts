/** Text on a chart that keeps clear of its edges and of other text. No React or DOM. */

/** A fair guess at a label's width, for where nothing can measure it. */
export const guessWidth = (text: string, fontSize = 10) => text.length * fontSize * 0.58

/** Where a note beside a point goes: to its right, else to its left, else as far as it fits. */
export function besidePoint(at: number, width: number, { left, right }: { left: number; right: number }, gap = 5) {
  if (at + gap + width <= right) return { x: at + gap, anchor: 'start' as const }
  if (at - gap - width >= left) return { x: at - gap, anchor: 'end' as const }
  return { x: Math.max(left, right - width), anchor: 'start' as const }
}

export interface Labelled<T> {
  item: T
  /** The point, and the width of its text. */
  x: number
  y: number
  width: number
}
export interface PlacedLabel<T> extends Labelled<T> {
  /** The text's left edge and baseline. */
  textX: number
  textY: number
}

/**
 * Labels above their points, none over another, over another point or across a leader. Each moves up while
 * something is in its way. One with no room is left out (`dropped`). Earlier points choose first.
 */
export function placeLabels<T>(
  points: readonly Labelled<T>[],
  {
    left,
    right,
    top = 0,
    rowHeight = 13,
    ceiling,
  }: {
    left: number
    right: number
    top?: number
    rowHeight?: number
    /** The highest thing drawn at a pixel, which a label must stand above. */
    ceiling?: (x: number) => number | null
  },
): { labels: PlacedLabel<T>[]; dropped: T[] } {
  const labels: PlacedLabel<T>[] = [],
    dropped: T[] = []
  const placed: { left: number; right: number; top: number; bottom: number }[] = []
  for (const point of points) {
    const { x, width } = point
    if (right - left < width) {
      dropped.push(point.item)
      continue
    }
    // Centred over the point, or to one side of it. The lowest place found is used.
    let spot: PlacedLabel<T> | null = null
    for (const lean of [0.5, 0.12, 0.88]) {
      const textX = Math.min(right - width, Math.max(left, x - width * lean))
      const textY = lowestClear(point, textX)
      if (textY !== null && (!spot || textY > spot.textY + rowHeight / 2)) spot = { ...point, textX, textY }
    }
    if (spot) {
      labels.push(spot)
      placed.push(boxOf(spot.textX, spot.textY, width))
    } else dropped.push(point.item)
  }
  return { labels, dropped }

  function boxOf(textX: number, textY: number, width: number) {
    return { left: textX - 4, right: textX + width + 4, top: textY - rowHeight + 3, bottom: textY + 3 }
  }

  function lowestClear(point: Labelled<T>, textX: number): number | null {
    const { x, y, width } = point
    let start = y - 7
    if (ceiling)
      for (let px = textX; px <= textX + width; px += 4) {
        const level = ceiling(px)
        if (level !== null && Number.isFinite(level)) start = Math.min(start, level - 4)
      }
    for (let textY = start; textY - rowHeight + 3 >= top; textY -= 3) {
      const box = boxOf(textX, textY, width)
      const clear =
        placed.every(
          (other) =>
            box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom,
        ) &&
        points.every(
          (other) =>
            other === point ||
            other.x < box.left - 2 ||
            other.x > box.right + 2 ||
            other.y < box.top - 3 ||
            other.y > box.bottom + 3,
        ) &&
        // Nor across another label's leader, nor its own leader across a label.
        labels.every(
          (other) => other.x < box.left || other.x > box.right || box.bottom <= other.textY || box.top >= other.y,
        ) &&
        placed.every((other) => x < other.left || x > other.right || other.bottom <= box.top || other.top >= y)
      if (clear) return textY
    }
    return null
  }
}
