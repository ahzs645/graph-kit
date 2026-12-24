import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'

/** Keep this file free of other GraphKit modules and D3. Native apps bundle it alone for a web view. */

/** Ordered by X. Two points at one X end one leg and start the next, with no line between them. */
export interface ProfilePoint {
  x: number
  /** Null leaves a gap. */
  y: number | null
  /** Percent. Omit to measure it from the points. Null means unknown. */
  grade?: number | null
}
export interface ProfileReading {
  x: number
  y: number | null
  /** Share of the way along, 0 to 1. */
  fraction: number
  /** The nearest sample. */
  index: number
}
export interface ProfileShape {
  width: number
  height?: number
  /** Bars under the line, or the ground filled by its grade. */
  grades?: 'bars' | 'fill'
  axis?: boolean
  /** Fixed limits of the value axis. */
  domain?: readonly [number, number]
  /** The least range drawn, so level ground looks level. */
  minSpan?: number
}
export interface ProfilePlotProps extends Omit<ProfileShape, 'width'> {
  /** Names the chart for assistive technology. */
  label: string
  points: readonly ProfilePoint[]
  /** Measured from the page when omitted. */
  width?: number
  /** Shown above the line, opposite the reading. Omit it to place `describe` elsewhere. */
  title?: string
  /** The reading under the cursor, or the summary without one. */
  describe: (reading: ProfileReading | null) => string
  formatX?: (x: number) => string
  color?: string
  gradeColor?: (grade: number | null) => string
  /** Marks where the profile starts and ends. */
  ends?: boolean
  gridlines?: boolean
  /** Stop at the samples rather than between them. */
  snap?: boolean
  /** Ease from the last profile to a new one. */
  animate?: boolean
  /** `none` keeps a drag for the chart inside a sheet that would take it. */
  touchAction?: 'none' | 'pan-y'
  onCursor?: (reading: ProfileReading | null) => void
}

type Spot = { x: number; y: number | null }
const EDGE = 8
const GRADE_LIMIT = 15
const known = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n)

function segmentGrade(a: ProfilePoint, b: ProfilePoint) {
  if (a.grade === undefined && b.grade === undefined) return ((b.y! - a.y!) / (b.x - a.x)) * 100
  const given = [a.grade, b.grade].filter(known)
  return given.length ? given.reduce((sum, g) => sum + g, 0) / given.length : null
}

/** Screen positions for the renderer. Null without two places along X and one height. */
export function profileLayout(points: readonly ProfilePoint[], shape: ProfileShape) {
  const { width, height = 127, grades, axis = true, domain, minSpan = 0 } = shape
  const heights = points.flatMap((p) => (known(p.y) ? [p.y] : []))
  const start = points[0]?.x,
    along = points.length ? points[points.length - 1].x - start : 0
  if (!heights.length || !(along > 0) || !(width > EDGE * 2)) return null
  let low = Infinity,
    high = -Infinity
  for (const y of heights) {
    low = Math.min(low, y)
    high = Math.max(high, y)
  }
  if (domain) [low, high] = domain
  const span = Math.max(minSpan, high - low) || 1
  const bars = grades === 'bars'
  const base = height - (axis ? 22 : 6) - (bars ? 12 : 0)
  const bottom = base - (bars ? 23 : 11)
  const right = width - EDGE
  const px = (x: number) => EDGE + ((x - start) / along) * (right - EDGE)
  const py = (y: number) => bottom - ((y - low) / span) * (bottom - EDGE)
  const line: Spot[] = []
  const slopes: { from: number; to: number; y: readonly [number, number]; grade: number | null }[] = []
  const gaps: [number, number][] = []
  points.forEach((p, i) => {
    const last = points[i - 1]
    if (last && p.x <= last.x) line.push({ x: px(p.x), y: null })
    else if (last) {
      if (known(last.y) && known(p.y))
        slopes.push({ from: px(last.x), to: px(p.x), y: [py(last.y), py(p.y)], grade: segmentGrade(last, p) })
      else gaps.push([px(last.x), px(p.x)])
    }
    line.push({ x: px(p.x), y: known(p.y) ? py(p.y) : null })
  })
  /** Between two samples the height is on the line drawn between them. */
  function read(x: number, snap = false): ProfileReading {
    let index = 0
    points.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(points[index].x - x)) index = i
    })
    const at = snap ? points[index].x : Math.max(start, Math.min(start + along, x))
    let { y } = points[index]
    if (points[index].x !== at) {
      const next = points.findIndex((p) => p.x > at)
      const a = points[next - 1],
        b = points[next]
      y = known(a.y) && known(b.y) ? a.y + ((b.y - a.y) * (at - a.x)) / (b.x - a.x) : null
    }
    return { x: at, y: known(y) ? y : null, fraction: (at - start) / along, index }
  }
  return {
    width,
    height,
    left: EDGE,
    right,
    base,
    line,
    slopes,
    gaps,
    px,
    py,
    read,
    invert: (at: number) => start + ((at - EDGE) / (right - EDGE)) * along,
    ticks: [0, 0.5, 1].map((t) => ({ value: start + along * t, x: EDGE + (right - EDGE) * t })),
  }
}

/** Percent grade as a bar height. A cliff does not hide the rest. */
export const gradeBar = (grade: number) => Math.max(-GRADE_LIMIT, Math.min(GRADE_LIMIT, grade * 0.85))

const at = (n: number) => +n.toFixed(2)
function runs(line: readonly Spot[]) {
  const out: { x: number; y: number }[][] = [[]]
  for (const { x, y } of line)
    if (y === null) out.push([])
    else out[out.length - 1].push({ x, y })
  return out.filter((run) => run.length > 1)
}
export function profilePaths(line: readonly Spot[], base: number) {
  const parts = runs(line).map((run) => {
    const d = run.map((p, i) => (i ? 'L' : 'M') + at(p.x) + ' ' + at(p.y)).join('')
    return { d, area: `${d}L${at(run[run.length - 1].x)} ${base}H${at(run[0].x)}Z` }
  })
  return { line: parts.map((p) => p.d).join(''), area: parts.map((p) => p.area).join('') }
}

function heightOn(line: readonly Spot[], x: number) {
  const next = line.findIndex((p) => p.x >= x)
  const b = line[next],
    a = line[next - 1] ?? b
  if (!b || a.y === null || b.y === null) return null
  return b.x > a.x ? a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) : b.y
}

function useEased(line: readonly Spot[], on: boolean) {
  const shown = useRef(line)
  const [frame, setFrame] = useState<{ to: readonly Spot[]; line: readonly Spot[] } | null>(null)
  useLayoutEffect(() => {
    const from = shown.current
    if (!on || !from.length || from === line || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shown.current = line
      return
    }
    const began = performance.now()
    let id = 0
    function draw(now: number) {
      const t = Math.max(0, Math.min(1, (now - began) / 180)),
        eased = 1 - (1 - t) ** 3
      const next =
        t === 1
          ? line
          : line.map(({ x, y }) => {
              const old = heightOn(from, x)
              return { x, y: y === null || old === null ? y : old + (y - old) * eased }
            })
      shown.current = next
      setFrame(t === 1 ? null : { to: line, line: next })
      if (t < 1) id = requestAnimationFrame(draw)
    }
    draw(began)
    return () => cancelAnimationFrame(id)
  }, [line, on])
  return frame?.to === line ? frame.line : line
}

/** The width given, or the element's own as the page lays it out. */
export function useHostWidth(host: RefObject<HTMLElement | null>, given?: number) {
  const [measured, setMeasured] = useState(320)
  useLayoutEffect(() => {
    const element = host.current
    if (given !== undefined || !element || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      if (element.clientWidth) setMeasured(element.clientWidth)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [given, host])
  return given ?? measured
}

/** False for the one pass that finds the width, which the page never paints, so a chart draws once and not twice. */
export function useMeasured(given?: number) {
  const [measured, setMeasured] = useState(given !== undefined || typeof window === 'undefined')
  useLayoutEffect(() => setMeasured(true), [])
  return measured
}

const NONE: readonly Spot[] = []

/** One measured quantity along a route or a recording, with a cursor that reads it. */
export function ProfilePlot({
  label,
  points,
  width: given,
  height,
  title,
  describe,
  formatX = String,
  color = 'currentColor',
  grades,
  gradeColor = () => color,
  ends = false,
  gridlines = true,
  axis = true,
  domain,
  minSpan,
  snap = false,
  animate = false,
  touchAction = 'pan-y',
  onCursor,
}: ProfilePlotProps) {
  const host = useRef<HTMLDivElement>(null)
  const width = useHostWidth(host, given)
  const [cursor, setCursor] = useState<number | null>(null)
  const low = domain?.[0],
    high = domain?.[1]
  const layout = useMemo(
    () =>
      profileLayout(points, {
        width,
        height,
        grades,
        axis,
        minSpan,
        domain: low === undefined || high === undefined ? undefined : [low, high],
      }),
    [points, width, height, grades, axis, minSpan, low, high],
  )
  const line = useEased(layout?.line ?? NONE, animate)
  // The host element stays mounted, so the first drawable data finds a measured width.
  if (!layout) return <div ref={host} data-graphkit="profile" />
  const { base, left, right, read } = layout
  const first = points[0].x,
    last = points[points.length - 1].x
  const reading = cursor === null || cursor < first || cursor > last ? null : read(cursor, snap)
  const text = describe(reading)
  const paths = profilePaths(line, base)
  const filled = grades === 'fill'
  const start = line.find((p) => p.y !== null)!
  const end = line.filter((p) => p.y !== null).pop()!

  function show(x: number | null) {
    setCursor(x)
    onCursor?.(x === null ? null : read(x, snap))
  }
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width) show(read(layout!.invert(((e.clientX - box.left) * width) / box.width), snap).x)
  }
  function key(e: KeyboardEvent) {
    const from = reading?.index ?? -1
    let next: number
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = points.length - 1
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const step = e.key === 'ArrowRight' ? 1 : -1
      next = from + step
      // The first press shows the start. Two samples at one X are one stop.
      while (from >= 0 && points[next]?.x === points[from].x) next += step
    } else return
    e.preventDefault()
    show(points[Math.max(0, Math.min(points.length - 1, next))].x)
  }

  return (
    <div ref={host} data-graphkit="profile" style={{ width: given ?? '100%', minWidth: 0 }}>
      {title !== undefined && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
          <strong>{title}</strong>
          <span>{text}</span>
        </div>
      )}
      <svg
        width={width}
        height={layout.height}
        viewBox={`0 0 ${width} ${layout.height}`}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={reading?.index ?? 0}
        aria-valuetext={text}
        style={{
          display: 'block',
          maxWidth: '100%',
          outline: 'none', // the cursor shows where the keyboard is
          cursor: 'crosshair',
          touchAction,
          userSelect: 'none',
        }}
        onKeyDown={key}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons === 1) point(e)
        }}
        onPointerDown={(e) => {
          if (e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          point(e)
        }}
        onPointerCancel={() => show(null)}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && !e.buttons) show(null)
        }}
        onBlur={() => show(null)}
      >
        {gridlines &&
          [0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={`M${left + ((right - left) * i) / 4} 6V${base}`}
              stroke="currentColor"
              opacity={0.12}
              strokeDasharray="2 3"
            />
          ))}
        {filled ? (
          layout.slopes.map(({ from, to, y, grade }) => (
            <path
              key={from}
              data-graphkit="profile-grade"
              d={`M${at(from)} ${base}V${at(y[0])}L${at(to)} ${at(y[1])}V${base}Z`}
              fill={gradeColor(grade)}
              opacity={grade === null ? 0.45 : 0.9}
            />
          ))
        ) : (
          <path data-graphkit="profile-area" d={paths.area} fill={color} opacity={0.14} />
        )}
        <path
          data-graphkit="line"
          d={paths.line}
          fill="none"
          stroke={filled ? 'currentColor' : color}
          strokeWidth={filled ? 1.75 : 2.2}
          strokeLinejoin="round"
        />
        {grades === 'bars' &&
          layout.slopes.map(({ from, to, grade }) => {
            if (grade === null) return null
            const bar = gradeBar(grade)
            return (
              <rect
                key={from}
                data-graphkit="profile-grade"
                x={from}
                width={to - from}
                y={base - Math.max(0, bar)}
                height={Math.abs(bar)}
                fill={gradeColor(grade)}
                opacity={0.48}
              />
            )
          })}
        <path d={`M${left} ${base}H${right}`} stroke="currentColor" opacity={0.22} />
        {layout.gaps.length > 0 && (
          <path
            data-graphkit="profile-gap"
            d={layout.gaps.map(([from, to]) => `M${at(from)} ${base}H${at(to)}`).join('')}
            stroke={filled ? gradeColor(null) : 'currentColor'}
            strokeWidth={4}
            strokeDasharray="3 3"
            opacity={filled ? 1 : 0.3}
          />
        )}
        {ends && (
          <g data-graphkit="profile-ends" stroke="white">
            <circle cx={start.x} cy={start.y!} r={3.5} fill="#16a34a" />
            <rect x={end.x - 3} y={end.y! - 3} width={6} height={6} fill="#dc2626" />
          </g>
        )}
        {reading && (
          <g data-graphkit="profile-cursor" pointerEvents="none">
            <path d={`M${layout.px(reading.x)} 5V${base}`} stroke="currentColor" strokeDasharray="2 2" />
            {reading.y !== null && (
              <circle
                cx={layout.px(reading.x)}
                cy={layout.py(reading.y)}
                r={4}
                fill={filled ? 'currentColor' : color}
                stroke="white"
              />
            )}
          </g>
        )}
        {axis &&
          layout.ticks.map(({ value, x }, i) => (
            <text
              key={i}
              x={x}
              y={layout.height - 5}
              fontSize={10}
              fill="currentColor"
              textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
            >
              {formatX(value)}
            </text>
          ))}
      </svg>
    </div>
  )
}
