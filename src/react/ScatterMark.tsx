import * as d3 from 'd3'

export type ScatterShape = 'dot' | 'square' | 'triangle' | 'star' | 'cross'
/** a marker shape at (cx, cy), radius r */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function Mark({ shape = 'dot', cx, cy, r, ...paint }: { shape?: ScatterShape; cx: number; cy: number; r: number; [attr: string]: any }) {
  if (shape === 'square') return <rect x={cx - r * 0.8} y={cy - r * 0.8} width={r * 1.6} height={r * 1.6} {...paint} />
  if (shape === 'triangle') return <path d={`M${cx},${cy - r} L${cx + r},${cy + r * 0.8} L${cx - r},${cy + r * 0.8} Z`} {...paint} />
  if (shape === 'star') return <path d={d3.symbol(d3.symbolStar, r * r * 3)() ?? ''} transform={`translate(${cx},${cy})`} {...paint} />
  if (shape === 'cross') return <path d={`M${cx - r},${cy - r}L${cx + r},${cy + r}M${cx - r},${cy + r}L${cx + r},${cy - r}`} fill="none" stroke={paint.fill} strokeOpacity={paint.opacity} strokeWidth={3} />
  return <circle cx={cx} cy={cy} r={r} {...paint} />
}
