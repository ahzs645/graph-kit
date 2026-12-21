/** Reduce only dense, screen-space linear paths. Retain source order, gaps, extent and extrema.
 * Original data still drives hit testing, ranges, markers, tables and portable exports. */
export function envelope<T extends { x: number; y: number | null }>(points: T[], width: number): T[] {
  if (points.length < Math.max(64, width * 5)) return points
  const output: T[] = []
  let start = 0
  while (start < points.length) {
    const p = points[start]
    if (p.y === null) {
      output.push(p)
      do {
        start++
      } while (start < points.length && points[start].y === null)
      continue
    }
    let low = start,
      high = start
    const column = Math.floor(p.x)
    let j = start + 1
    while (j < points.length && points[j].y !== null && Math.floor(points[j].x) === column) {
      if (points[j].y! < points[low].y!) low = j
      if (points[j].y! > points[high].y!) high = j
      j++
    }
    output.push(p)
    const a = Math.min(low, high),
      b = Math.max(low, high)
    if (a > start && a < j - 1) output.push(points[a])
    if (b !== a && b > start && b < j - 1) output.push(points[b])
    if (j - 1 > start) output.push(points[j - 1])
    start = j
  }
  return output
}
