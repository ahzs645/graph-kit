/** Settings that turn a portable figure into artwork for a printed page. Pure data and
 * validation. The drawing is in publication-svg.ts. */
import { check, color, label, number, record } from './report-core.js'

export type PublicationPreset = 'screen' | 'journal'
export type PublicationAspect =
  | { mode: 'free' }
  /** A cross plot: one pair of limits for X and Y, and a square panel. */
  | { mode: 'equal' }
  /** Plot area width over height. */
  | { mode: 'panel'; ratio: number }
  /** Drawn length of one Y unit over one X unit. */
  | { mode: 'units'; ratio: number }
/** y = slope * x + intercept. Slope 1 is the 1:1 line. */
export type ReferenceLine = {
  slope: number
  intercept?: number
  label?: string
  /** Lengths of dash and gap, such as '4 3'. Each unit is 0.7 of the line width. An empty string is solid. */
  dash?: string
  color?: string
}
export type PublicationLegend =
  | 'auto'
  | 'top'
  | 'right'
  | 'bottom'
  | 'inside-top-left'
  | 'inside-top-right'
  | 'inside-bottom-left'
  | 'inside-bottom-right'
  | 'none'
export interface Publication {
  preset?: PublicationPreset
  /** Final printed width. Every size in points is true at this width. */
  widthMm?: number
  /** Final printed height, for the free aspect. */
  heightMm?: number
  aspect?: PublicationAspect
  referenceLines?: ReferenceLine[]
  fontSizePt?: number
  fontFamily?: string
  lineWidthPt?: number
  /** Diameter. */
  markerSizePt?: number
  frame?: 'box' | 'axes' | 'none'
  ticks?: 'in' | 'out' | 'none'
  minorTicks?: boolean
  grid?: 'none' | 'major'
  legend?: PublicationLegend
  /** For example '(a)'. In a figure of several panels the letter advances. */
  panelLabel?: string
  /** Which way box summaries run. */
  orientation?: 'horizontal' | 'vertical'
  /** Print the title, description and source. Journals put them in the caption. */
  showTitle?: boolean
}

/** What a setting can apply to: the figure kind, with an XY chart named by its view. */
export type PublicationTarget =
  | 'line'
  | 'scatter'
  | 'bar'
  | 'distribution'
  | 'panels'
  | 'histogram'
  | 'box'
  | 'matrix'
  | 'radar'
  | 'grid'
export interface PublicationChoice {
  value: string
  label: string
  help?: string
  /** The setting also takes a ratio. */
  needsRatio?: boolean
  /** Narrower than the field's own list. */
  appliesTo?: readonly PublicationTarget[]
}
export interface PublicationField {
  key: keyof Publication
  label: string
  help: string
  /** 'aspect' is a choice of mode with a ratio where the choice needs one. 'lines' is a list of reference lines. */
  control: 'choice' | 'number' | 'text' | 'toggle' | 'aspect' | 'lines'
  group: 'page' | 'shape' | 'axes' | 'style'
  choices?: readonly PublicationChoice[]
  /** Common values to offer beside a number. */
  suggestions?: readonly { value: number; label: string }[]
  /** Limits of the number, or of the panel ratio for 'aspect'. */
  min?: number
  max?: number
  step?: number
  unit?: 'mm' | 'pt'
  /** Longest text, or most lines. */
  maxLength?: number
  /** What applies when the setting is absent. Null keeps the chart's own setting. */
  default: Record<PublicationPreset, string | number | boolean | null>
  appliesTo: readonly PublicationTarget[]
}

const continuous = ['line', 'scatter', 'panels'] as const
const framed = ['line', 'scatter', 'bar', 'distribution', 'panels', 'histogram', 'box'] as const
const every = [...framed, 'matrix', 'radar', 'grid'] as const
/** Printed width of a panel grid without one of its own. */
export const gridWidthMm = 180
const both = <T>(value: T) => ({ screen: value, journal: value })
const pick = (...entries: [value: string, label: string][]): PublicationChoice[] =>
  entries.map(([value, label]) => ({ value, label }))

/** Everything a host needs to build its own controls. The limits here are the ones readPublication enforces. */
export const publicationFields: readonly PublicationField[] = [
  {
    key: 'preset', label: 'Style', group: 'page', control: 'choice', appliesTo: every, default: both('screen'),
    help: 'Journal is black on white in a sans-serif type, with a boxed frame, inward ticks and no grid.',
    choices: pick(['screen', 'Screen'], ['journal', 'Journal']),
  },
  {
    key: 'widthMm', label: 'Printed width', group: 'page', control: 'number', unit: 'mm', min: 40, max: 400, step: 0.1,
    appliesTo: every, default: { screen: null, journal: 83 },
    help: 'Text and lines keep their size in points at this width. Check the width your journal asks for.',
    suggestions: [
      { value: 83, label: 'One column, Copernicus' },
      { value: 84.6, label: 'One column, ACS' },
      { value: 90, label: 'One column, Elsevier' },
      { value: 120, label: 'Wide, Copernicus' },
      { value: 140, label: 'One and a half columns, Elsevier' },
      { value: 178, label: 'Two columns, ACS' },
      { value: 190, label: 'Two columns, Elsevier' },
    ],
  },
  {
    key: 'heightMm', label: 'Printed height', group: 'page', control: 'number', unit: 'mm', min: 30, max: 600, step: 0.1,
    appliesTo: [...framed, 'grid'], default: both(null), help: 'Only for the free shape. Other shapes set the height themselves.',
  },
  {
    key: 'aspect', label: 'Shape', group: 'shape', control: 'aspect', min: 0.2, max: 5, step: 0.05,
    appliesTo: framed, default: both('free'),
    help: 'The shape of the plot area, without its labels.',
    choices: [
      { value: 'free', label: 'Free', help: 'The chart keeps its own shape.' },
      { value: 'equal', label: 'Equal axes (1:1)', help: 'One range for X and Y in a square panel. Where their limits differ, the wider range is used.', appliesTo: continuous },
      { value: 'panel', label: 'Width : height', needsRatio: true, help: 'Plot area width divided by its height.' },
      { value: 'units', label: 'Y unit : X unit', needsRatio: true, help: 'Drawn length of one Y unit divided by one X unit.', appliesTo: continuous },
    ],
  },
  {
    key: 'referenceLines', label: 'Reference lines', group: 'shape', control: 'lines', maxLength: 8,
    appliesTo: continuous, default: both(null), help: 'y = slope × x + intercept. A slope of 1 is the 1:1 line.',
  },
  {
    key: 'fontSizePt', label: 'Text size', group: 'style', control: 'number', unit: 'pt', min: 4, max: 24, step: 0.5,
    appliesTo: every, default: { screen: null, journal: 8 }, help: 'All text, at the printed width.',
  },
  {
    key: 'fontFamily', label: 'Typeface', group: 'style', control: 'text', maxLength: 100, appliesTo: every,
    default: { screen: null, journal: 'Arial, Helvetica, sans-serif' }, help: 'One or more family names, separated by commas.',
  },
  {
    key: 'lineWidthPt', label: 'Line width', group: 'style', control: 'number', unit: 'pt', min: 0.5, max: 6, step: 0.25,
    appliesTo: [...framed, 'radar', 'grid'], default: { screen: 1.5, journal: 1 },
    help: 'Data lines. The frame and ticks are drawn at 0.6 of it, and never thinner than 0.5 pt.',
  },
  {
    key: 'markerSizePt', label: 'Marker size', group: 'style', control: 'number', unit: 'pt', min: 1, max: 20, step: 0.5,
    appliesTo: [...continuous, 'radar', 'grid'], default: { screen: 4.5, journal: 3.5 }, help: 'Marker diameter.',
  },
  {
    key: 'frame', label: 'Frame', group: 'axes', control: 'choice', appliesTo: [...framed, 'grid'], default: { screen: 'axes', journal: 'box' },
    help: 'Lines around the plot area.', choices: pick(['box', 'Box'], ['axes', 'Left and bottom'], ['none', 'None']),
  },
  {
    key: 'ticks', label: 'Ticks', group: 'axes', control: 'choice', appliesTo: [...framed, 'grid'], default: { screen: 'none', journal: 'in' },
    help: 'Inward ticks on a box repeat on the opposite side.', choices: pick(['in', 'Inward'], ['out', 'Outward'], ['none', 'None']),
  },
  {
    key: 'minorTicks', label: 'Minor ticks', group: 'axes', control: 'toggle', appliesTo: [...framed, 'grid'], default: both(false),
    help: 'Unlabelled ticks between the labelled ones.',
  },
  {
    key: 'grid', label: 'Grid', group: 'axes', control: 'choice', appliesTo: [...framed, 'grid'], default: { screen: null, journal: 'none' },
    help: 'Lines at the labelled ticks.', choices: pick(['none', 'None'], ['major', 'At labelled ticks']),
  },
  {
    key: 'legend', label: 'Legend', group: 'style', control: 'choice',
    appliesTo: ['line', 'scatter', 'bar', 'distribution', 'panels', 'box', 'radar', 'grid'], default: { screen: null, journal: 'auto' },
    help: 'Automatic uses a corner without data, else the space above, and leaves out a legend of one series.',
    choices: pick(
      ['auto', 'Automatic'], ['top', 'Above'], ['bottom', 'Below'], ['right', 'Right'], ['inside-top-left', 'Inside, top left'],
      ['inside-top-right', 'Inside, top right'], ['inside-bottom-left', 'Inside, bottom left'],
      ['inside-bottom-right', 'Inside, bottom right'], ['none', 'None'],
    ),
  },
  {
    key: 'panelLabel', label: 'Panel label', group: 'page', control: 'text', maxLength: 20, appliesTo: every, default: both(null),
    help: 'For example (a). It advances through a figure of several panels.',
  },
  {
    key: 'orientation', label: 'Direction', group: 'shape', control: 'choice', appliesTo: ['box'], default: both('horizontal'),
    help: 'Vertical puts the values on the Y axis.', choices: pick(['horizontal', 'Horizontal'], ['vertical', 'Vertical']),
  },
  {
    key: 'showTitle', label: 'Print the title', group: 'page', control: 'toggle', appliesTo: every, default: { screen: true, journal: false },
    help: 'Journals put the title in the caption. Off also leaves out the description and source.',
  },
]
const byKey = new Map(publicationFields.map((f) => [f.key, f]))

/** What a panel grid decides for all of its panels. A panel's own value for these is not used. */
export const pageSettings = ['preset', 'widthMm', 'fontSizePt', 'fontFamily', 'showTitle'] as const satisfies readonly (keyof Publication)[]

/** The field list for one figure, without the choices that do not suit it. */
export function publicationFieldsFor(target: PublicationTarget): PublicationField[] {
  return publicationFields
    .filter((f) => f.appliesTo.includes(target))
    .map((f) => (target === 'grid' && f.key === 'widthMm' ? { ...f, default: both(gridWidthMm) } : f))
    .map((f) => (f.choices ? { ...f, choices: f.choices.filter((c) => !c.appliesTo || c.appliesTo.includes(target)) } : f))
}

export function publicationTarget(figure: { kind: string; options: object }): PublicationTarget {
  return (figure.kind === 'xy' ? (figure.options as { view: string }).view : figure.kind) as PublicationTarget
}

/** Rebuild from an allowlist. A setting that would change how a figure reads is refused where it has
 * no meaning: equal or unit axes and reference lines on categories or bins. Settings of style that a
 * figure has no use for are kept and do nothing. */
export function readPublication(input: unknown, target?: PublicationTarget): Publication {
  const raw = record(input)
  const out: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined) continue
    const field = byKey.get(name as keyof Publication)
    check(field, 'unknown publication setting ' + JSON.stringify(name.slice(0, 40)))
    const wrong = 'invalid publication ' + name
    if (field.control === 'number') {
      check(number(value) && value >= field.min! && value <= field.max!, `${wrong}, expected ${field.min} to ${field.max}`)
      out[name] = value
    } else if (field.control === 'choice') {
      check(field.choices!.some((c) => c.value === value), wrong)
      out[name] = value
    } else if (field.control === 'toggle') {
      check(typeof value === 'boolean', wrong)
      out[name] = value
    } else if (field.control === 'text') {
      check(label(value).length <= field.maxLength!, wrong)
      check(name !== 'fontFamily' || /^[\p{L}\p{N}][\p{L}\p{N} ,_-]*$/u.test(value as string), wrong)
      out[name] = value
    } else if (field.control === 'aspect') {
      check(target !== 'grid', 'each panel of a grid has a shape of its own, set it there')
      out[name] = readAspect(value, field, target)
    } else {
      check(Array.isArray(value) && value.length <= field.maxLength!, wrong)
      check(!value.length || !target || field.appliesTo.includes(target), 'reference lines need a line, scatter or panels figure')
      out[name] = value.map(readLine)
    }
  }
  return out as Publication
}

function readAspect(value: unknown, field: PublicationField, target?: PublicationTarget): PublicationAspect {
  const { mode, ratio } = record(value)
  const choice = field.choices!.find((c) => c.value === mode)
  check(choice, 'unknown aspect mode')
  check(!target || !choice.appliesTo || choice.appliesTo.includes(target), `the ${mode} aspect needs a line, scatter or panels figure`)
  if (!choice.needsRatio) return { mode } as PublicationAspect
  // The shape of a panel is bounded here. The shape a unit ratio gives depends on the data, and is checked when drawn.
  check(number(ratio) && ratio > 0, 'the aspect needs a ratio above zero')
  if (mode === 'panel') check(ratio >= field.min! && ratio <= field.max!, `expected a width to height ratio of ${field.min} to ${field.max}`)
  return { mode, ratio } as PublicationAspect
}

function readLine(value: unknown): ReferenceLine {
  const raw = record(value)
  check(number(raw.slope), 'a reference line needs a slope')
  const line: ReferenceLine = { slope: raw.slope }
  if (raw.intercept !== undefined) {
    check(number(raw.intercept), 'invalid reference line intercept')
    line.intercept = raw.intercept
  }
  if (raw.label !== undefined) line.label = label(raw.label)
  if (raw.dash !== undefined) {
    check(typeof raw.dash === 'string' && /^[0-9. ]{0,40}$/.test(raw.dash), 'invalid dash pattern')
    line.dash = raw.dash
  }
  if (raw.color !== undefined) line.color = color(raw.color)
  return line
}

/** Drop what a figure of another kind cannot use, for example after a change of view. */
export function publicationFor(target: PublicationTarget, publication: Publication): Publication {
  const out = Object.fromEntries(
    Object.entries(publication).filter(([key]) => byKey.get(key as keyof Publication)?.appliesTo.includes(target)),
  ) as Publication
  const mode = byKey.get('aspect')!.choices!.find((c) => c.value === out.aspect?.mode)
  if (mode?.appliesTo && !mode.appliesTo.includes(target)) delete out.aspect
  return out
}

/** The screen style alone asks for nothing, so the figure keeps its usual artwork. */
export const isPublication = (p?: Publication): p is Publication =>
  !!p && Object.entries(p).some(([key, value]) => value !== undefined && (key !== 'preset' || value !== 'screen'))

const oneToOne = (line: ReferenceLine) => line.slope === 1 && !line.intercept
export const isCrossPlot = (p?: Publication) => p?.aspect?.mode === 'equal' && !!p.referenceLines?.some(oneToOne)
/** Equal axes and a 1:1 line, keeping every other setting. */
export function crossPlot(p: Publication = {}): Publication {
  const lines = p.referenceLines ?? []
  return {
    ...p,
    aspect: { mode: 'equal' },
    referenceLines: lines.some(oneToOne) ? lines : [{ slope: 1, intercept: 0, label: '1:1', dash: '4 3' }, ...lines].slice(0, 8),
  }
}

/** The value in use for a setting: the figure's own, else that of its preset. Null is the chart's own. */
export function publicationValue<K extends keyof Publication>(p: Publication, key: K): Publication[K] | null {
  if (p[key] !== undefined) return p[key]
  const value = byKey.get(key)!.default[p.preset ?? 'screen']
  return (key === 'aspect' ? { mode: value } : value) as Publication[K] | null
}
