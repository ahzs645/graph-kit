/** the × of a marked filter, as SVG path data, centred on (x, y) with half-width `s` */
export function crossPath(x: number, y: number, s = 3.2): string {
  const f = (v: number) => +v.toFixed(2)
  return `M${f(x - s)},${f(y - s)}L${f(x + s)},${f(y + s)}M${f(x - s)},${f(y + s)}L${f(x + s)},${f(y - s)}`
}
