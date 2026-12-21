import { useId } from 'react'
import type { ScaleLinear } from 'd3'
import { INK_LIGHT, OCT1_HATCH } from '../theme.js'

/** Highlight or hatch intervals on a descending spectral axis. */
export interface Region { lo: number; hi: number; fill?: string; label?: string; hatch?: boolean }

export function SpectralRegions({ x, height, regions }: { x: ScaleLinear<number, number>; height: number; regions: readonly Region[] }) {
  const hatchId = useId()
  const [hiWn, loWn] = x.domain() as [number, number]
  const shown = regions.filter((r) => r.hi > loWn && r.lo < hiWn)
  return <g pointerEvents="none">
    {shown.some((r) => r.hatch) && <defs>
      <pattern id={hatchId} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={6} height={6} fill={OCT1_HATCH.fill} /><line x1={0} y1={0} x2={0} y2={6} stroke={OCT1_HATCH.stroke} strokeWidth={2} />
      </pattern>
    </defs>}
    {shown.map((r) => {
      const left = x(Math.min(r.hi, hiWn)), right = x(Math.max(r.lo, loWn))
      return <rect key={`${r.lo}-${r.hi}`} x={left} width={Math.max(0, right - left)} height={height}
        fill={r.hatch ? `url(#${CSS.escape(hatchId)})` : r.fill ?? INK_LIGHT.shade}>{r.label && <title>{r.label}</title>}</rect>
    })}
  </g>
}
