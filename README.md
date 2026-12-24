# GraphKit

GraphKit provides TypeScript statistics, plot geometry and SVG renderers for scientific charts. The first consumer is [Aethmodular](https://github.com/ahzs645/aethmodular). The original implementations and numerical regression tests come from [its gallery at 0824eae1](https://github.com/ahzs645/aethmodular/tree/0824eae142cb43ea0d25b54a99f530cf270d1b0b/gallery/app).

## Use the package

This repository is distributed by Git commit. Depend on `git+https://github.com/ahzs645/graph-kit.git#<commit>` and npm builds it on install. Packages in one application must name the same commit, or each gets a copy of its own. To work on both at once, link it as a local package with a file dependency on `@ahzs645/graph-kit`. Use Node 22 or newer, install with `npm ci` in this directory, then run `npm test`. This builds ESM and TypeScript declarations under `dist/` and runs the numerical and rendering tests. Use `npm run build` to recompile after editing. A bundler consuming a local symlink should deduplicate React, React DOM and D3.

Import the modules you need. Calculation modules can run in Node without a browser or a React root.

```ts
import { regression } from '@ahzs645/graph-kit/stats'
import { pairDomain, inDomain } from '@ahzs645/graph-kit/axes'

const x = [-1, 1, 2, 3]
const y = [0, 2, 4, 6]
const fit = regression(x, y)
const axes = pairDomain(x, y, { mode: 'From 0,0', identity: true, log: false })
const visible = x.filter((v, i) => inDomain(axes, v, y[i]))
```

The fit uses all four pairs. Three points appear inside the axes. Exclusions belong to the host and must be applied before fitting. A marker for an excluded observation can still have a tooltip and a record link.

## Modules

| Import under `@ahzs645/graph-kit/` | Responsibility |
| --- | --- |
| `stats`, `regressionCI`, `regressionMethods` | Descriptive statistics, regression, uncertainty, estimators and fit styles |
| `axes`, `scatter`, `plotOrientation`, `facets`, `stacked` | Domains, projections, transposition and panel geometry |
| `distribution`, `ecdf`, `spectra`, `heatMatrix` | Bin membership, density scaling, empirical distributions, channel summaries and cell lookup |
| `table-chart`, `table-chart-layout`, `table-figure`, `table-rows` | A table's rows grouped into bars or counted in bins, their layout, and the way to live plots and printed figures |
| `format`, `fitLabel`, `timeTicks`, `theme` | Numbers, labels, measurement, time axes, paired display and print colours |
| `chart-style` | Ready-made and saved looks, colours by name, safe palettes, and what a host stores |
| `react/Axes`, `react/CategoryAxis`, `react/RefLines` | Fitted ticks and labels, grid, agreement lines, bands and markers |
| `react/ScatterMark`, `react/ScatterLayer`, `react/HitLayer` | Point shapes, focus and pin overlays, nearest-point lookup and pointer events |
| `react/SweepPlot`, `react/IntervalStrip` | Lines, steps, bars, intervals and grouped forest plots |
| `react/HeatMatrix`, `react/HeatCell` | Matrix layout, accessible hover and keyboard navigation, cell labels |
| `react/Sparkline` | The shape of a series beside its printed value |
| `react/ProfilePlot` | Elevation along a route or a value along a recording, with grade bars or fill, end marks, gaps and a cursor |
| `react/SpectrumPlot`, `react/SpectralRegions` | Reversed spectral axes, multi-grid traces, interval ribbons, hatching and readouts |

## Bind the host once

Factories accept the hooks and components needed by each renderer. Bind them once outside React render functions so chart state and pointer indexes survive re-renders. See [the renderer tests](test/plots.test.mjs) for self-contained examples of every family.

```tsx
import { XAxis, YAxis } from '@ahzs645/graph-kit/react/Axes'
import { createSweepPlot } from '@ahzs645/graph-kit/react/SweepPlot'
import { useDimensions, useTooltip } from './host'

export const SweepPlot = createSweepPlot({
  XAxis, YAxis, useDimensions, useTooltip, useGroupDomain: () => null,
})
```

The [host types](src/react/host.ts) describe the tooltip portal and size measurement. The host supplies selection state, field pickers, menus, record links, legend controls, linked axes and any application-specific data conversions. The SVG classes and export attributes are preserved for host styling and export. A line series with `gaps: true` breaks at missing values. Histogram bins retain source row indices.

The default ink uses light figure colours. The theme registry maps colour pairs for dark displays and light exports. Its active theme is shared within a module instance. Applications rendering multiple simultaneous themes should use explicit colours or scoped styles.

### Profiles

`ProfilePlot` needs no factory. It measures its own width unless given one, and takes its ink from `currentColor`.

```tsx
import { ProfilePlot } from '@ahzs645/graph-kit/react/ProfilePlot'

<ProfilePlot
  label="Elevation by distance"
  title="Elevation"
  points={[{ x: 0, y: 812 }, { x: 40, y: 806 }, { x: 80, y: null }, { x: 120, y: 790 }]}
  describe={(at) => (at ? `${at.x} m: ${at.y ?? 'unknown'}` : '790 to 812 m')}
  grades="bars"
  ends
  onCursor={(at) => moveMapMarker(at?.fraction ?? null)}
/>
```

Order the points by X. A null height leaves a gap, and two points at one X end one leg and begin the next. `grades` is `bars` for a row under the line or `fill` to colour the ground through `gradeColor`. A point's own `grade` replaces the measured one. X and Y must share a unit for a measured grade. `snap` stops the cursor at samples, `domain` and `minSpan` set the value range, and `animate` eases between profiles. Keep the `points` array stable between renders.

A saved figure takes the same style. Set `area`, `ends` or `grades` on a series of a `panels` figure, or tick them in the chart editor.

### Sections

`SectionPlot` draws several measured things on one pair of axes: ground, lines, bands, stems, trees and scan returns. Describe the layers once. The page, a canvas and the saved figure all draw from them.

```tsx
import { SectionPlot } from '@ahzs645/graph-kit/react/SectionPlot'
import { drawLayers, sectionFigure, type Layer } from '@ahzs645/graph-kit/section'

const layers: Layer[] = [
  { kind: 'area', name: 'Ground', color: '#7c7360', points: ground },
  { kind: 'area', name: 'Envelope', span: '6 m below the wire', color: '#ff5a4d', opacity: 0.14, points: envelope },
  { kind: 'line', name: 'Wire', color: '#fff6de', print: '#b45309', points: wire },
  { kind: 'dots', name: 'Returns', color: '#7fc4ff', points: returns },
]
<SectionPlot label="Span 2" layers={layers} x={[0, 120]} y={[600, 660]} height={190} stops={stations} describe={read} />
const figure = sectionFigure({ title: 'Span 2', xLabel: 'Along the span (m)', unit: 'm', layers })
```

- `to` on a point sets the other end of an area or stem. Without it they reach the foot of the plot. Null is a gap.
- `name` puts a layer in the saved figure, and layers sharing a name are one series. `print` is its colour on paper.
- `rules` are labelled lines at one X or Y. `zones` shade a range. `xAxis`, `yAxis` and `ink` set ticks, titles and colours.
- `stops` gives the chart a cursor for the pointer and the arrow keys. `onSelect` answers a click or Enter.
- `tip` shows the reading beside the cursor, on the side with room. `describe` says it to a screen reader.
- `scan` reads anywhere instead of at stops. `wrap` makes X go round, such as 360 for a bearing, and `onPan` drags the view along. `cursor` hands the reading to the page.
- `notes` label a point. They change sides at an edge, and use their `short` words on a narrow chart.
- `inset`, `xAxis` and `yAxis` may be functions, so the room and the ticks follow the width. `frameTicks` gives round values.
- `placeLabels` keeps many names clear of each other and says which had no room.
- Lines are kept while only the cursor moves. Pass the same `layers` array until the data changes.
- `drawLayers` paints the same layers on a canvas for a scan the reader zooms. `differenceAreas` splits cut from fill.
- `SectionLayers`, `SectionAxes` and `PatternZones` are the parts, for an editor with handles of its own.

### Radar

`RadarPlot` compares up to a few things on shares from 0 to 1. The rings take the room the names leave, and names that would touch are left out. The pointer and the arrow keys read one axis at a time. A null share leaves a gap. The saved figure is the `radar` kind below.

```tsx
<RadarPlot label="Regions" axes={[{ id: 'parks', label: 'Parks', title: 'Park area' }, …]} series={[{ id: 'hart', color: '#06b6d4', values: [0.6, null, 0.8] }]} describe={read} />
```

## Portable report charts

`@ahzs645/graph-kit/report` is a standalone TypeScript module for saved figures. It works in a worker, browser or Node process. It has no React or DOM imports.

A value axis without limits or ticks of its own ends on round numbers, as a live chart does. `options.horizontal` turns bars on their side and `series.colors` gives each bar its own colour. Upright category names wrap onto as many as three lines, and years or numeric classes are labelled at intervals when they would run together.

```ts
import { readChart, renderChartSvg } from '@ahzs645/graph-kit/report'

const chart = readChart({
  kind: 'xy', version: 1,
  options: {
    view: 'line', width: 900, height: 480, legend: 'bottom',
    xLabel: 'Time (s)', yLabel: 'Response', grid: true,
  },
  series: [
    { name: 'Run A', points: [[0, 1], [1, 4], [2, 2]] },
    { name: 'Run B', points: [[0, 2], [1, 3], [2, 1]], dash: '6 3' },
  ],
})
const svg = renderChartSvg(chart)
```

Keep the JSON spec for editing. The renderer validates the version, numeric pairs, styles and bounds on every render. It draws lines in input order, scatter points or grouped bars at numeric X positions. Bars require distinct X values within a series. The view is `line`, `scatter` or `bar`. The legend is `bottom`, `right` or `none`. Optional settings include `xMin`, `xMax`, `yMin`, `yMax`, `title`, `axisColor`, `axisTitleSize` and `tickLabelSize`. Series accept a hex colour in `color`, a dash pattern and `hidden`. At least one series must be visible. Limits are 32 series and 50,000 points per chart.

For a specialized axis, project the points in the host and pass them to `renderSeriesLine(points, box, color, dash)`. This clips line segments at the plot edges without document-wide SVG identifiers. The module exports the shared colours and dash patterns as `reportColors` and `reportDashes`.

### Distributions

Use increasing positive boundaries and one nonnegative value per interval. The horizontal axis is logarithmic. The `bins` view plots each value at the geometric centre of its interval. The `cumulative` view starts at zero and places each running total at the upper boundary. Both views use the same automatic horizontal range. Set `xMin` and `xMax` to the outside boundaries to show the entire range.

```ts
import { readDistribution, renderChartSvg } from '@ahzs645/graph-kit/report'

const plot = readDistribution({
  kind: 'distribution', version: 1,
  options: {
    width: 900, height: 480, legend: 'right', view: 'cumulative',
    percent: true, xMin: 1, xMax: 1000, xLabel: 'Size', yLabel: 'Cumulative share (%)',
  },
  series: [{ name: 'Run A', edges: [1, 10, 100, 1000], values: [25, 60, 15] }],
})
const svg = renderChartSvg(plot)
```

Use `percent: true` for input already in percentages. It sets a 100% cumulative scale for totals up to 100.5 to allow for rounding. The renderer never rescales the input to make it sum to 100. Use `yMax` to override the scale.

### Editing and exporting

- `pasteXYSeries(chart, text, index, name)` replaces one series or appends at the series count. Paste two numeric columns without headings, separated by tabs, commas or semicolons.
- `parseBinValues(text, expectedCount)` accepts a row or column of values, or contiguous low, high, value rows. A single heading is optional. It returns values and any explicit boundaries. Both paste functions reject invalid measurements before changing a chart.
- `moveSeries(series, from, to)` keeps the original colours and dash patterns when positions change. `chartCsv(chart)` exports source values for all series, including hidden ones. Distributions with different boundaries use one row per series and bin.
- `chartDataUrl(chart)` returns an SVG image URL. The optional browser module exports `chartPngDataUrl(chart, pixelWidth?)` for a saved preview and `rasterizeSvg(svg, pixelWidth?)` for PNG bytes. Pass only SVG from a trusted renderer.

### Document Kit

Register the renderer once in the browser. A recipe figure can use `image: { chart: '{{ plot }}', pixelWidth: 1800 }` with either kind of plot.

```ts
import { renderChartSvg } from '@ahzs645/graph-kit/report'
import { rasterizeSvg } from '@ahzs645/graph-kit/report-browser'
import { createDiagramRegistry, graphKitAdapter } from 'document-kit/diagrams'
import { renderRecipeWithCharts } from 'document-kit/recipe'

const diagrams = createDiagramRegistry([graphKitAdapter(renderChartSvg)], rasterizeSvg)
const { document } = await renderRecipeWithCharts(compiledRecipe, { plot }, diagrams)
```

Document Kit retains the SVG alongside its PNG fallback. A worker without a canvas can use a previously rendered image in the recipe's `cachedImage` field. Refresh that image when editing the spec. The [Document Kit diagrams guide](https://github.com/ahzs645/document-kit/blob/main/docs/diagrams.md) covers the recipe syntax.

### Publication figures

Add a `publication` object to any portable figure to draw it at its printed size. Without it the artwork does not change. The `screen` style with no other setting is the same as none.

```ts
import { crossPlot, renderChartSvg } from '@ahzs645/graph-kit/report'

const svg = renderChartSvg({
  kind: 'xy', version: 1,
  series: [{ name: 'Site one', points: [[1.2, 1.4], [3.1, 2.8], [6.4, 6.9]] }],
  options: { view: 'scatter', width: 900, height: 480, legend: 'bottom', xLabel: 'Method A (µg m⁻³)', yLabel: 'Method B (µg m⁻³)' },
  publication: crossPlot({ preset: 'journal', widthMm: 83 }),
})
```

`crossPlot` sets equal axes and a 1:1 line and keeps the other settings. One unit of the SVG is one point, so 8 pt text prints as 8 pt text. The tag carries `data-width-mm` and `data-height-mm`, and its `width` and `height` are that size in CSS pixels.

| Setting | What it does | Journal default |
| --- | --- | --- |
| `preset` | `screen`, or `journal` for black ink, a sans-serif face, a boxed frame, inward ticks and no grid | |
| `widthMm`, `heightMm` | Printed size. The height is for the free shape only | 83, own shape |
| `aspect` | `free`, `equal`, `{mode: 'panel', ratio}` for plot width ÷ height, or `{mode: 'units', ratio}` for the drawn length of one Y unit ÷ one X unit | `free` |
| `referenceLines` | Up to 8 lines of `slope` and `intercept`, with a `label`, `dash` and `color` | |
| `fontSizePt`, `fontFamily` | All text | 8, Arial |
| `lineWidthPt`, `markerSizePt` | Data lines and marker diameter. The frame is 0.6 of the line and never under 0.5 pt | 1, 3.5 |
| `frame`, `ticks`, `minorTicks`, `grid` | `box`, `axes` or `none`; `in`, `out` or `none`; on or off; `major` or `none` | `box`, `in`, off, `none` |
| `legend` | `auto`, `top`, `bottom`, `right`, `inside-top-left` and the other corners, or `none` | `auto` |
| `panelLabel` | Such as `(a)`. The letter advances through several panels | |
| `orientation` | `horizontal` or `vertical` box summaries | `horizontal` |
| `showTitle` | Print the title, description and source, which journals want in the caption | off |

- **Equal axes and limits.** Each axis works out its range as usual, chosen limits included. Both then use the wider range. So `yMax: 12` alone extends X to 12 too, and `xMin: 0, xMax: 10` with `yMin: -5, yMax: 5` gives -5 to 10 on both. Panels in one figure share the range.
- **Automatic legend.** It takes the first corner with no data in it, else the space above the plot. One series on its own has no legend. A chart with `legend: 'none'` stays without one.
- **Where settings apply.** Equal axes, unit ratios and reference lines need a line, scatter or panels figure and are refused on bars, bins and boxes. A style setting with no use in a figure does nothing. `publicationFor(target, publication)` drops both sorts, for example after a change of view.
- **Labels.** Names wrap, then turn on end. Tick numbers that would touch are left out and their ticks stay. A panel too small for its rows is refused with the reason. Histograms print counts outside the bins on the axis title, and boxes print `n` beside each name. Say in the caption what the ends of the whiskers are, `boxCaption(figure)` has a sentence for it.
- **Panels.** The Y title is the panel's label and unit. Set `yLabel` on a panel to give the title yourself and use the label as a heading.

`publicationFields` describes every setting: its label, help, control, choices, limits, default for each preset and the figures it suits. Build controls from it rather than from a copy of the list. `publicationFieldsFor(publicationTarget(figure))` is the part for one figure, and `readPublication` checks a value against the same limits. In React, `PublicationFields` from `react/ChartEditor` draws those controls and the shared editor includes it.

The width suggestions are starting points. Check your journal's own instructions. PNG files from the editor, and from `rasterizeSvg` without a pixel width, are 600 dots per inch at the printed width.

### Panel grids

A `grid` puts figures of any kind side by side and under each other and prints them as one. Their plot areas line up, whatever room the labels of each take.

```ts
const figure = {
  kind: 'grid', version: 1, options: { title: '' }, columns: 2, shareY: true, legend: 'bottom',
  panels: [{ figure: before }, { figure: after, title: 'Corrected' }],
  publication: { preset: 'journal', widthMm: 170, panelLabel: '(a)' },
}
```

| Setting | Meaning |
| --- | --- |
| `columns` | 1 to 12. Panels fill the rows from the left. `span` on a panel makes it wider |
| `widths` | Plot areas are equally wide. `[2, 1]` sets proportions. `'match'` makes shaped plots of the first row equally tall, such as a 1.6 : 1 panel beside a 1 : 1 one |
| `gapMm` | Space between panels, 3 mm by default and 1 mm with more than 6 columns |
| `shareX`, `shareY` | One range for each column, or row, printed on the outer panels alone. Titles, scales and groups have to agree. Equal axes keep one range for X and Y, so the ranges tied to them widen together. `'all'` takes one range over every panel |
| `axisTitles` | `each`, or `outer` to print a title that all panels have once, below or beside the figure |
| `legend` | `each`, or one legend `top`, `bottom` or `right` with every distinct entry. `auto` is one below, and none for a single entry |

- **What the page decides.** The grid's `publication` sets the style, width, type size, typeface and title for all panels. A panel's own `publication` sets its shape, reference lines, marker and line sizes, legend and height.
- **Heights.** A panel's own aspect settles its height, 1:1 included. A free panel fills its row. `heightMm` on the grid is shared among rows without a shape.
- **Labels.** `panelLabel` on the grid advances over the panels, and after (z) come (aa) and (ab). `title` on a panel prints beside its letter.
- **Not in line.** Matrices, radars and stacked `panels` figures take the whole width of their column and keep their own margins.

With `axisTitles: 'outer'` or more than 6 columns, headings wrap, and a number under one panel gives way to that of the next.

A grid holds up to 48 panels and 200,000 readings. `panelGrid([first, second], { columns: 2 })` joins figures you already have and moves their page settings to the grid. In the editor, **Put in a panel grid** under Data does this, and each panel keeps its own fields. CSV files list the panels one after another.

### One chart split into panels

`split` draws an XY chart as a grid, one panel for each group. The chart keeps its data in one piece, so a new reading finds its panel by itself.

```ts
const figure = {
  kind: 'xy', version: 1,
  series: [{ name: 'Monitor', points, groups: ['2024-01-03', '2024-01-04', …] }],
  options: { view: 'scatter', …, split: { by: 'month', showN: true } },
}
```

| Setting | Meaning |
| --- | --- |
| `by` | `value` for the text in `groups`, such as a site. `month`, `season`, `year` or `weekday` of the dates in `groups`, or of X on a date axis, in UTC. `series` for a panel for each series |
| `order` | Names of panels in the order wanted. Others follow in calendar order, by size for numbers, or as they come in the data |
| `columns` | 1 to 12. The default suits the number of panels |
| `showN` | The number of readings after each name, one for each series |
| `seasons` | `[{ name: 'Dry', months: [10, 11, 12, 1, 2] }, …]`. The default is Dec–Feb, Mar–May, Jun–Aug and Sep–Nov |
| `shareX`, `shareY` | One range for all panels, which is the default. Dates have a range for each panel |
| `gapMm` | Space between panels |

`groups` has one entry for each point. A point without a group goes to a last panel, **No group**, so none is lost. A series without `groups` stands in every panel, such as a curve for comparison, and the figure check says so when it is drawn as points. Fits and limits of agreement are worked out for each panel. One with too few points goes without, which the figure check lists too. Colours keep one scale over all panels, and a line does not run from one January to the next.

`splitChart(figure)` gives the grid itself with `notes`, for a host or an author who wants to edit the panels one by one. A split chart has no inset and cannot be a panel of another grid. `pasteGroups` fills `groups` from a column.

### Reversed axes

`xReverse`, `yReverse` and `y2Reverse` run an axis from high to low, on linear, log and date scales: wavenumbers from 4000 to 1500 cm^−1, or pressure and depth downwards. The limits stay the lower and the upper number. Ticks, bands, lines, labels, fits, error bars and insets follow, and bars hang from zero. In a `panels` figure, `xReverse` belongs to the figure and `yReverse` to each panel. GraphKit has no broken axes. A gap in a line comes from `maxGap`.

### Hatching

`hatch` fills bars, stacked areas, bands from error bars and shaded ranges with `diagonal`, `back-diagonal`, `cross`, `horizontal`, `vertical` or `grid` lines over a light tint of their colour. Histograms, and areas and ranges in a `panels` figure, take it too. Box plots have `hatches`, one for each group. The lines are plain paths cut to the shape. An SVG pattern would need an id, which clashes when figures are joined in one file, and Word and PDF tools drop it.

### Number of readings

`showN: true` prints *n*. Bars need `counts` on a series, one number for each bar, and print it under their group. Points print it with the name of their series, or in a corner when there is no legend. A series of means takes the sum of its `counts`. Histograms print it with the title of the counts. Box plots print it beside each label unless `showN` is false.

### Matrices with a scale of colours

`colorScale` on a `matrix` colours the cells from a palette and draws its bar. Three palettes have two sides around a light middle: `rdbu`, `puor` and `brbg`. For correlations:

```ts
{ kind: 'matrix', …, colorScale: { palette: 'rdbu', reverse: true, center: 0, min: -1, max: 1 }, decimals: 2 }
```

Equal distances from `center` get colours of equal strength. Numbers in the cells are black or white, whichever has more contrast, which is always 4.5 to 1 or better. `showValues: false` leaves them out, and a missing cell keeps its dash.

### Error bars and markers

An XY series takes `yErrors` and `xErrors` with one entry for each point: a distance either side, a pair `[below, above]`, or null for none. Automatic ranges include them. They work on lines, scatter plots and, for Y, on bars that stand side by side. In a panels figure use `band`, `range` and `marksOnly` for Y intervals. CSV and the data table give the lower and upper ends. In the editor, paste a third column for the Y error, or four columns for X, Y, X error and Y error.

`marker` is `circle`, `square`, `triangle` or `diamond`, and `open: true` outlines it. Both work on XY series and on the series of a panels figure. An XY line shows markers only when it has a `marker`. A chart that uses error bars, markers or a fit is drawn by the publication renderer even without a `publication` object, in the screen style at the chart's own size.

### Points, curves and marked ranges in one chart

These settings work on line and scatter charts, alone or as a panel of a grid. A chart that uses one is drawn by the publication renderer.

| Setting | Meaning |
| --- | --- |
| `draw` on a series | `points`, `line` or `both`, whatever the view. A line over a scatter plot is solid unless it has a `dash` |
| `order` on a series | Higher numbers are drawn on top. The legend keeps the order of the list. Fitted lines are drawn after all series |
| `lineWidthPt`, `markerSizePt` on a series | Sizes for one series |
| `opacity` on a series | 0.05 to 1, so that crowded markers show where they pile up |
| `band: true` on a series | Shade between the ends of its `yErrors` instead of drawing a bar at each point. A null error leaves a gap |
| `labels` on a series | `[{ point: 5, text: 'Darkest group' }]`, up to 100. `point` counts from 0. Each label takes a side that is free, or the `side` you give |
| `options.shades` | Up to 16 ranges, `{ axis: 'x', from: 1.9, to: 2.6, label: 'Range used' }`. Without one end a range reaches the edge. The label is a legend entry. On bars, use the numeric axis |
| `options.annotations` | Vertical and horizontal lines. The `label` may be empty, and `color` and `dash` are optional |
| `publication.referenceLines` | Sloped lines |

### Density and colour by value

For a cloud of points that hides itself, set `density` on a series drawn as points. The plot then shows how many points lie in each cell, for up to 200,000 points. For a third variable, give the series `colorValues`, one number or null for each point. Null is drawn grey and named in the legend.

```js
series: [{ name: 'Hours', points, density: { shape: 'hex', across: 40 } }]
series: [{ name: 'Samples', points, colorValues: [12.1, 13.4, null] }]
options: { colorScale: { label: 'Temperature (°C)', palette: 'cividis' } }
```

`shape` is `hex` or `square`, and `across` is the number of cells in the width of the plot, 10 to 150. Cells are even in the space of the axes, so on log axes they are even in the logs. They are regular for the shape of the figure's aspect, or of its width and height. Empty cells stay white. Points outside the axes are not counted. A fitted line uses all points, not the cells.

`options.colorScale` is the one scale of a chart, printed as a bar on the right:

| Setting | Meaning |
| --- | --- |
| `label` | Title of the bar, `Count` for cells |
| `palette` | `viridis` by default, `cividis`, `greys`, `blues`, or `rdbu`, `puor` or `brbg` for values on both sides of a middle. All can be read with colour vision deficiency. In grey, the two sides of those three look alike |
| `reverse` | Turn the palette round |
| `scale` | `'log'` for even steps in the logs |
| `min`, `max` | Ends of the scale. Values past an end take its colour, and the bar gets a point there |
| `center` | The middle of a two-sided palette. By default zero when the values lie on both sides of it, else halfway |
| `bar: false` | Leave out the bar |

`pasteColorValues(chart, text, index)` reads the values from one spreadsheet column.

### Log axes

Set `options.xScale` or `options.yScale` to `'log'` on a line or scatter chart. Ticks stand at decades, with small ticks at 2 to 9 between them. Shorter ranges also label 2 and 5. Limits, listed ticks, reference lines and shaded ranges must be above zero. Equal axes need the same scale on both. Bars are refused, because they start at zero.

A log axis has no place for zero or a negative value. A chart with such values gives an error that says how many there are. With `nonPositive: 'omit'` they are left out, and the axis title prints how many. An error bar that reaches zero runs to the edge of the plot without a cap.

A fit on a chart with a log axis must say where its line is straight, in `fit.space`:

| `space` | Line | Printed |
| --- | --- | --- |
| `linear` | y = a + b·x. It is a curve on log axes | As before |
| `log-log` | y = a·x^b | Exponent and factor with their intervals |
| `log-y` | log₁₀ y = a + b·x | Slope and intercept of the logs |
| `log-x` | y = a + b·log₁₀ x | Slope and intercept |

The box always names the space. In log space, R² and RMSE are those of the logs, a Deming `lambda` is the ratio of error variances of the logs, and points at or below zero are left out and counted. A line fitted to log Y goes through the geometric mean of Y at each X, not the arithmetic mean, so it reads lower than a mean of the values. York and origin fits are linear only.

### Dates

With `options.xScale: 'time'`, X holds dates. Write them as `2024-03`, `2024-03-05` or `2024-03-05 14:30`, or give milliseconds since 1970. All dates are in UTC unless they name a zone. Day-first and month-first dates such as 05/03/2024 are refused, because nothing says which they are. Limits, listed ticks, vertical lines and shaded ranges take the same dates, and `maxGap` is in milliseconds.

The axis picks the finest step of minutes, hours, days, Mondays, months or years whose labels have room. The month, day or year goes on a second line where it changes. Small ticks mark the steps between. Bars can stand on dates too. Fits, sloped lines and 1:1 shapes need a numeric X axis. For a trend, give X as years.

### A right-hand axis

A series with `axis: 'right'` is measured on a second Y axis. Its settings are `y2Label`, `y2Min`, `y2Max` and `y2Scale: 'log'`, and the legend marks its series with "(right axis)". The two scales are free of each other, so where two lines cross means nothing. Two panels with a shared X axis avoid that reading. Horizontal lines and shaded ranges of Y are on the left axis.

### Stacked areas

`options.stacked: true` on a line chart piles its series into areas. Every series needs the same X values, in rising order, and values of zero or more. A series with a `draw` setting is not stacked and lies over the areas, for example a measured total with `draw: 'both'`. Set `yMin: 0` to see whole areas.

### Bland–Altman plots

`blandAltman(chart)` turns a scatter chart of one method against another into the differences Y − X against their means, and `blandAltman(chart, 'percent')` gives each difference in percent of its mean. Methods with different units in their axis titles are refused. The points carry `agreement: {}`, which any scatter series can have. It draws the bias, the limits of agreement at bias ± 1.96 SD, and a shaded 95 % confidence interval around each of the three (`ci: false` leaves them out), with the numbers in a box.

The limits take the differences as normal, independent, and alike over the whole range. If the differences grow with the mean, use percent or fit the logs. With several readings of one subject or site, or with days that follow each other, the intervals are too narrow. The standard error of a limit is SD·√(1/n + 1.96²/(2(n − 1))), as in Bland and Altman (1999), and the intervals use Student's t. `agreement(differences)` returns the numbers.

### Insets

`options.inset: { chart, corner, width, height, outline }` puts a small chart in a corner of a line, scatter or bar chart. `chart` is a whole specification of its own. Width and height are shares of the plot, labels included, 0.2 to 0.7 and 0.4 by default. Without a `corner` it takes the one with the fewest data. Its text is 0.85 of the figure's unless its `publication` sets `fontSizePt`. `outline: true` marks the part of the plot that the limits of the inset cover.

### Box plots

`boxFigure(groups, unit)` draws boxes from readings, and `pasteBoxes(text, unit)` from spreadsheet rows. A `group` splits each label into boxes side by side, in colours with a legend.

```js
boxFigure([
  { label: 'North', group: 'Winter', values: [2.1, 3.4, 2.8, 5.0] },
  { label: 'North', group: 'Summer', values: [1.0, 1.6, 0.9, 2.2] },
], 'BC (µg m^{-3})', { whiskers: 'tukey' })
```

Quartiles are interpolated linearly, as in numpy and type 7 of R. `whiskers` is `tukey` (the last reading within 1.5 interquartile ranges of the box), `range`, `p5-p95` or `p10-p90`. Readings past the whiskers are circles, up to 500 a box, and means are diamonds. The number of readings stands under each label. `boxCaption(figure)` writes the sentence that a caption needs. `scale: 'log'`, `domain`, `colors` and `labelTitle` set the axes and the look, and `publication.orientation` turns the boxes upright. A figure may also carry only the summaries, as before.

### Figure check

`checkFigure(figure)` lists what a reader, a reviewer or a printer may trip over, at the printed size. The editor shows how many there are under the drawing while you edit, and each finding leads to the setting that answers it.

```js
checkFigure(figure, { minFontPt: 6, minLinePt: 0.5 })
// [{ rule: 'text-size', level: 'problem', message: '2 texts print below 6 pt, …', panel: '(b)' }]
```

It looks for text below a size, thin lines, squeezed, overlapping or cut text, points and error bars outside the axes, axes without a title or unit, equal quantities on unequal axes, colours that are hard to tell apart, several series without a legend, crowded points, what a split had to leave out, and boxes with few readings or unexplained whiskers. A `problem` is likely to be sent back or misread, and `advice` may have a good reason against it.

Colours are compared only between series that share their marker and dash. Each pair is simulated for red-, green- and blue-blind sight at full strength (Machado and others, 2009) and measured in CIE L\*a\*b\*, where less than 12 counts as alike, and in grey by lightness, where less than 8 does. These limits are a rule of thumb, not a standard. Text is measured with the widths of Arial, or with a font passed as the third argument. Subscripts and superscripts print at 0.72 of the size and are not listed on their own. The check does not judge the data, and an empty list is no proof that a figure is right.

### Fitted lines

Give a scatter series a `fit` to draw a line through its points over their X range, with a box of statistics.

```ts
{ name: 'Filters', points, fit: { method: 'deming', lambda: 2.5, band: true } }
```

| Setting | Meaning |
| --- | --- |
| `method` | `ols`, `deming`, `york`, or `origin` for least squares through zero |
| `lambda` | For `deming`: variance of the Y error ÷ variance of the X error. The default of 1 is orthogonal regression |
| `band` | Shade the 95 % confidence band of the line |
| `box` | A corner such as `inside-top-left`, or `false`. The default is a corner clear of the data, or the emptiest |
| `show` | Any of `equation`, `ci`, `r2`, `rmse`, `n` and `method`. All by default |
| `color`, `dash`, `lineWidthPt`, `label` | Look of the line and its band, and a legend entry of its own. By default the line takes the colour of its series and shares its entry |

York needs `xErrors` and `yErrors` above zero for every point, the same on both sides, and reads them as one standard deviation with no correlation between X and Y. The numbers come from the `stats` and `regressionCI` modules. Intervals and bands are percentiles of 500 bootstrap resamples of whole points, which takes the points as independent, and they need 8 points. Above 50,000 points the line is fitted without them, because resampling takes too long. For daily series with month-to-month persistence they are too narrow. R² is the squared correlation, whichever line is drawn, except through the origin, where it is 1 − RSS/Σy² and marked as uncentred. RMSE is the vertical distance from the drawn line, over n. The fit uses every point of the series, also those outside the axis limits. `seriesFit(series)` returns the numbers, to quote the same values in the text.

### Subscripts, superscripts and italics

Titles, axis titles, legend entries, tick labels, categories and line labels take a small markup in every figure kind.

| Write | For |
| --- | --- |
| `PM_{2.5} (µg m^{-3})` | PM₂.₅ (µg m⁻³) |
| `*{R}^{2}`, `*{τ}` | italic R squared, italic tau |
| `\_{` | the characters `_{` themselves |

The braces are required, so `site_a`, `2^3` and `p*` stay as written. A hyphen before a number in a raised or lowered part becomes a minus sign. Publication figures also set the characters ⁻³ and ₂ this way, so the typeface needs only plain digits, and put a true minus sign on negative numbers. With an outlined font italics are the same face slanted. Tables, CSV files and the SVG title use `plainText(label)`, which has no markup.

### Branded report figures

For grouped bars, set `options.categories` to the ordered labels and use zero-based category indices for X.
A missing point stays absent. CSV output uses the original category and numeric value. Set `dataLabels: true`
for bar values, `yStep` for a regular tick interval measured from the axis minimum, and `yFormat` to
`percent` (percentage points, 25 means 25%) or `currency` (CAD). Supply enough width for the labels.

The optional second argument of `renderChartSvg` is a trusted font provider with
`measure(text, size)` and `outline(text, size, x, y)` returning advance width and SVG path data.
It embeds labels as paths with accessible names, including distribution labels. A host can use its
own fonts in the same standalone graphic in browsers, Word, PDFs, and fontless PNG renderers.

### Chart styles

A style is a named look for any figure: size, type, lines, frame, legend and colours. It never holds data, limits, labels or notes, and applying one leaves them alone.

```js
import { applyStyle, builtInStyles, openStyle, styleFile, styleFrom } from '@ahzs645/graph-kit/chart-style'

const { style } = builtInStyles.find((s) => s.id === 'copernicus')
const styled = applyStyle(figure, style)
const mine = styleFrom(styled, 'My paper')      // the look of a figure under a name
const { name, text } = styleFile(mine)          // my-paper.chart-style.json
const again = openStyle(text)                   // checked, or an error that says what is wrong
```

```json
{
  "kind": "graph-kit-style", "version": 1, "name": "My paper",
  "publication": { "preset": "journal", "widthMm": 83, "fontSizePt": 8, "lineWidthPt": 1 },
  "widthsMm": [83, 120],
  "byType": { "scatter": { "aspect": { "mode": "equal" }, "referenceLines": [{ "slope": 1, "label": "1:1" }] } },
  "palette": ["#0072b2", "#d55e00"],
  "names": [{ "name": "Addis Ababa", "color": "#0072b2", "marker": "circle" }, { "name": "HIPS", "color": "#882255" }]
}
```

- **`publication`** holds what suits every figure. **`byType`** has settings for one kind, named as in `publicationFields`. Only there can a style have a shape, a direction or lines for reference.
- **Equal axes and 1:1 lines** from a style land only where both axes show one quantity: the same unit and scale, and titles that share a word, such as *Filter BC (µg)* and *Monitor BC (µg)*. They never land on dates, on two substances in one unit, or where the limits of X and Y were set apart. A shape or line that the figure has stays. All ready-made styles bring them to such a pair, and so does a saved look, unless it was taken from a comparison on free axes.
- **`widthsMm`** lists the publisher's widths. A figure takes the narrowest one that is as wide as it was, or `publication.widthMm` when it had none. A grid or a split chart takes the widest.
- **`names`** keep the colour of a site or a method in every kind of chart: series, groups of boxes, and the bars of a single series by category. Case, spacing and subscripts make no difference. A marker is used where the series is drawn as points.
- **`palette`** colours the rest. `applyStyle(figure, style, { colors: 'names' })` leaves those as they are, and `'none'` leaves all colours.
- **`safePalettes`** are Okabe–Ito without its yellow, two of Paul Tol's, and one that also holds in grey. Every pair is at least 12 apart in the figure check's measure, for every kind of sight.

For a look that a whole paper shares, `applyStyle(figure, style, { beneath: true })` puts the style under the figure's own settings when it is drawn, and `withoutStyle(edited, style)` takes it out again before the figure is saved.

#### Where the ready-made styles come from

The pages were read on 2026-12-23. Guidelines change, so check them before you submit. `builtInStyles` has the same facts in `guide`.

| Style | From the guidelines | Our own choice |
| --- | --- | --- |
| AMT and other Copernicus journals | Not narrower than 80 mm, one sans-serif typeface such as Arial or Helvetica, colours for readers with colour vision deficiency, no title in the figure ([submission](https://www.atmospheric-measurement-techniques.net/submission.html), [manuscript preparation](https://publications.copernicus.org/for_authors/manuscript_preparation.html)). 83 and 120 mm come from the [LaTeX template](https://publications.copernicus.org/Copernicus_LaTeX_Package.zip) | 8 pt text, 1 pt lines, the frame and ticks. The pages give no size for either |
| ACS journals | One column up to 240 pt (84.67 mm), two up to 504 pt (177.8 mm), text of 4.5 pt or more, lines of 0.5 pt or more, Helvetica or Arial ([author guidelines](https://researcher-resources.acs.org/publish/author_guidelines?coden=esthag)). *Environmental Science & Technology* asks for 8 pt text and at most four panels | 1 pt data lines, the frame and ticks. Subscripts print at 5.8 pt |
| Elsevier journals | 90, 140 and 190 mm, 7 pt text with subscripts of 6 pt or more ([sizing](https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-sizing)), lines from 0.1 to 1.5 pt ([types](https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-types), [questions](https://www.elsevier.com/about/policies-and-standards/author/artwork-and-media-instructions/artwork-faq)) | 8.5 pt text, which keeps subscripts above 6 pt |
| Slides, 16:9 | None. A sensible default | 338.7 × 190.5 mm, 24 pt text, 3 pt lines |
| Poster | None. A sensible default | 380 mm wide, 30 pt text, 4 pt lines |

#### Keeping a reader's styles

GraphKit stores nothing. The host passes a `StyleStore` to the editor, and the Style part then saves, renames, updates and deletes styles and keeps colours by name. Without one, the ready-made styles and style files still work.

```tsx
<ChartEditor initial={figure} styleStore={store} />
```

| Method | What the host does |
| --- | --- |
| `list()` | Gives `{ id, style }` for every saved style, in the order to show. Return what is stored as it is. GraphKit checks each one, and a damaged one does not hide the rest |
| `save(style, id?)` | Keeps a style and gives its id. Without an id it is new. With one it replaces that style, which is also how a style is renamed |
| `remove(id)` | Deletes it |
| `names()`, `saveNames(names)` | One list of colours by name for all papers, or null |
| `watch?(changed)` | Optional. Calls `changed` when another window changes the styles, and returns how to stop |

Each method returns a promise and may reject with a message for the reader. Make the store once, outside the component. `textStyleStore(localStorage)` is a complete one for a host without a database. `loadStyles(store)` reads a store with the same checks as the editor.

### Shared chart editor

The optional React entry point works with React 18 and 19. The host supplies a
dialog and controls what it saves. Editing a copy leaves the input untouched.

```tsx
import { ChartEditor } from '@ahzs645/graph-kit/react/ChartEditor'
import { blankChart } from '@ahzs645/graph-kit/editor'

<ChartEditor initial={blankChart()} onApply={(chart, svg) => save(chart, svg)} />
```

The drawing stays in view while the settings change. They stand beside it where the editor is at least 680 px wide, and
below it where it is narrower. Its own width counts, not that of the window, so it fits a column or a dialog. The settings
are in parts, and only those that suit the kind of figure are there:

| Part | Holds |
| --- | --- |
| Data | Pasted measurements, chart files, the table of readings, the split into panels with the group of each point, an inset, and the way into a panel grid |
| Series, Panels or Boxes | The chart type, and one series, panel or group at a time with its look, fit, colours and labels |
| Axes | Titles, scales, limits, ticks, frame and grid |
| Labels | Title, description, legend, reference lines, sloped lines, shaded ranges and the number of readings |
| Style | Ready-made and saved styles, colours by name, printed size and shape, type, lines and markers, and the colours of cells |
| Check | The findings of the figure check, each with a button to its setting, and the limits of the check |
| Export | PDF, SVG, PNG with its resolution, CSV and the chart file |

For a panel grid or a chart with an inset, **Settings for** chooses between the whole figure and one of its charts. **Undo**
and **Redo** take changes back and forth, **Reset chart** included. While a setting is wrong, the last drawing stays and the
reason stands below the field.

Pass `toolbar={(figure, change) => ...}` to add your own controls under the preview. It gets the figure
as edited so far.

The editor takes its text colour and typeface from the page. Set these properties on any element around it to fit it to
yours. Without them the colours follow the text colour, on light and dark pages alike.

| Property | Meaning |
| --- | --- |
| `--gk-text`, `--gk-muted`, `--gk-danger`, `--gk-warning` | Text, notes, removals and problems, and notices |
| `--gk-edge`, `--gk-line` | Edges of controls, which need a contrast of 3 to 1, and lines between sections |
| `--gk-field`, `--gk-hover`, `--gk-chosen` | Backgrounds of a field, of a button under the pointer and of the chosen entry |
| `--gk-accent`, `--gk-on-accent`, `--gk-focus` | The main button and the chosen part, the text on it, and the ring around the control in use |
| `--gk-radius`, `--gk-control-height`, `--gk-font-size` | 6px, 34px and 14px by default |
| `--gk-sticky-top` | How far below the top of the scrolling area the drawing stops, for a host with a fixed header |

For existing dialogs use the controlled `ChartStyleFields`, `ChartSeriesFields` and `PublicationFields`
with `chart` and `onChange`, or `AnalysisFields` with `figure` and `change` for the other kinds. `OpenChart` accepts a version 1 XY chart or a
`{renderer: "graph-kit", source: chart}` asset. `ChartTable` exposes the original
values of visible series in a paginated HTML table, including distribution bins.
CSV and JSON include hidden series. Use the host's `render` and `palette` props
for branded output. A new data sheet uses tab-separated column headings with
categories in column one. Empty cells stay missing.

For bars, set `horizontal` to place labels down the left and `stacked` to
accumulate positive and negative values separately. X remains the category or
position and Y the value in either orientation. Labels in narrow stacked segments
are omitted when they cannot fit. On numeric axes choose `xStep` / `yStep` or
ordered `xTicks` / `yTicks` such as `[{value: 2026, label: "FY26"}]`.
`annotations` draws up to 16 reference lines, e.g.
`[{axis: "y", value: 25, label: "Target"}]`. Set `description` for the
SVG description and accessible preview. A line's `maxGap` breaks it where the
distance between adjacent X measurements exceeds that value. Give time in
milliseconds when using epoch timestamps.

### Analysis figures

Use `readFigure(json)` to validate any portable figure and `renderChartSvg(figure)`
to draw it. For analysis figures use `analysisRows` or `analysisCsv` for the
underlying table. The XY and distribution editor still uses `readChart`.
Specialized figures keep their own data model and are edited in the source tool.

```ts
const figure = readAnalysis({
  kind: 'panels', version: 1, options: { title: 'Daily water temperature' },
  xLabel: 'Day', maxGap: 1,
  panels: [{
    label: 'Water temperature', unit: '°C',
    series: [{ name: 'Daily mean', band: 'Minimum to maximum', points: [
      { x: 1, y: 8, range: [6, 10] }, { x: 2, y: 9, range: [7, 11] },
      { x: 3, y: null }, { x: 4, y: 7 }
    ] }]
  }]
})
const { svg, plots } = analysisArtwork(figure)
const cursor = profileCursor([1, 2, 3, 4], plots[0])
```

Panels share an X axis and have independent Y scales. Supply increasing X
coordinates and measured bounds in the same units as the series. A null
observation, absent bounds or a gap over `maxGap` interrupts the corresponding
trace or band. Use `cursor.at(svgX)` for a station index in SVG coordinates,
`cursor.move(index, key)` for keyboard navigation and `cursor.position(x)` for
a shared indicator. Keep application selection and map state in the host.

Other kinds are `histogram` (contiguous bins with separate counts below, above
and missing), `box` (five-number summaries with sample sizes), `matrix` (labelled
rows and columns), `radar` (normalized values and optional signed weights) and
`grid` (a page of other figures).
Compute statistics and normalization in the producer. Use null for missing
cells, summaries or radar values. See `test/analysis.test.mjs` for examples.

### Figure editing and printing

Use `openFigure(text)` from `editor` for named GraphKit assets or raw charts. The shared React editor accepts a `Figure`. It exposes presentation controls and a paged table for analysis data. Changes to the units label do not convert measurements. Set `marksOnly` on a panel trace for independent observations and interval whiskers.

### Starting a chart

A new chart in the editor (`blankChart()` as `initial`) begins with the question **What kind of chart?** and a picture of each kind. Each starts with made-up data. `chartExamples()` in `@ahzs645/graph-kit/examples` returns the same list. As long as a figure holds data of an example, the editor says so and `checkFigure` reports the problem `example`.

A host can pass more to the editor:

- `charts`: other charts of the document, as `{ name, figure }`. They can be added as panels of a grid.
- `checkOptions`: the journal's limits for the figure check, such as `{ minFontPt: 7, widthsMm: [90, 190] }`.
- `pngDpi`: the resolution a PNG starts with.
- `pdfFonts`: TrueType fonts for the PDF, or a function that loads them when a PDF is made.

### Files at the printed size

```js
import { pngWithDpi, sizedSvg, svgToPdf } from '@ahzs645/graph-kit/report-export'
import { rasterizeSvg } from '@ahzs645/graph-kit/report-browser'

const svg = renderChartSvg(figure)
await svgToPdf(svg, { fonts: { regular, bold, italic } }) // vector PDF, one page of the printed size
sizedSvg(svg)                                             // the SVG with width and height in mm
await rasterizeSvg(svg, { dpi: 1000 })                    // PNG with 1000 dpi stored inside (browser)
pngWithDpi(png, 600)                                      // store a resolution in a PNG from elsewhere
```

`svgToPdf` needs no library. It draws the renderer's own SVG with lines, areas and real text, and stops with an error at anything it does not know. Pass an array for several pages. `fonts` are the bytes of TrueType files (`.ttf`). The glyphs in use are embedded, and the text can be searched and copied. A missing bold or italic face is made from the regular one. **Without `fonts` the PDF names Helvetica, Times or Courier and does not embed them.** Every reader shows such a file, but many journals refuse it, and characters outside Western European, Greek and common mathematical signs are an error. OpenType fonts with PostScript outlines (`.otf`), kerning, right-to-left scripts, CMYK colour and PDF/A are not supported.

The editor's Export part uses these. Its PDF has the size of the figure, its SVG has millimetres, and its PNG has 300, 600 or 1000 dpi. A PNG is limited to 8192 pixels a side and 32 million in all, and the editor says which resolution fits. Pass `pdfFonts` to embed fonts in its PDF. `renderChartSvg` itself still writes its size in pixels, with the millimetres in `data-width-mm` and `data-height-mm`, because applications read them. A chart without a printed width keeps its screen size, at 0.75 pt for a pixel.

Supply the editor's `writePdf` callback to use your application's font and PDF engine instead. It receives ordered SVG pages from `printPages` in `@ahzs645/graph-kit/print`. Pass a custom `pages` callback when using branded fonts. Boxes and matrix tiles repeat the global scale. The `vectorPdf` helper arranges pages on letter paper and accepts a host SVG drawing function. Only send artwork generated by a trusted renderer to a PDF engine.

Run `npm test` for model checks and deterministic SVG output comparisons. Examine any changes to the SVGs before updating the corresponding digest in `test/artwork.json`. Run `node scripts/benchmark.mjs` after building for warm median and p95 SVG times. Set `GRAPH_KIT_BUDGET_MS` on a consistent runner to fail on a median above your budget. The benchmark excludes font loading, rasterization, file saving and PDF layout.

### Live charts in a host application

Import `liveMarks` from `@ahzs645/graph-kit/react/LiveMarks` to draw projected
data while the host keeps control of selection. Use the shared interactive
plots below for new timelines, bands and scatter plots.
The host supplies scales, tooltip content, gestures, grid and annotation
layers. The shapes keep clipping, per-series opacity, signed dimensions and
missing-value breaks. Use `drawPoints(ctx, projectedPoints, radius)` for
canvas and `Measure` for compact signed bars. Specify the same scale bounds
for rows that must be compared. Keep the provider local to the application.

In a portable panels figure, each panel can carry up to 16 horizontal
`references` with a numeric `value`, a `label` and optional `color`,
`dashed` and `extendScale`. Guides outside the axis are hidden unless asked
to extend an automatic scale. Explicit domains win. Guides appear in
previews, print and JSON while CSV contains only the supplied readings.
Keep a separate report copy to edit marks, legends, grid, colours, axis and
range labels, and references without changing live data.

Use **Show in chart** to filter the visible series of a panel. At least one stays visible. The legend, automatic vertical scale, SVG and PDF follow this choice. The shared horizontal extent stays fixed. Hidden readings remain in the editable JSON and raw CSV, so this option cannot redact sensitive information. For interactive part-to-whole views, `ringSlices` returns SVG paths and original indices for positive values. The host supplies the legend and selection behavior.

### Interactive category charts and numeric profiles

Use `CartesianPlot` for a single value axis, including grouped, stacked or
ranked bars, targets over bars, and sampled profiles. Pass the host's measured
width and height in pixels. The optional legend uses 34 pixels of that height.

```tsx
import { CartesianPlot } from '@ahzs645/graph-kit/react/CartesianPlot'

<CartesianPlot
  label="Annual harvest"
  width={480} height={240}
  labels={['2023', '2024', '2025']}
  series={[
    {id: 'actual', kind: 'bar', label: 'Harvest', color: '#0f766e', values: [12, null, 9]},
    {id: 'goal', kind: 'line', label: 'Target', color: '#b45309', values: [10, 11, 12], dashed: true},
  ]}
  formatValue={n => n + ' m³'}
/>
```

Row indices drive inspection, `selectedIndex` and `onSelect`. Duplicate labels
retain separate positions. Use arrows or Home/End to inspect, Enter or Space to
select, and Escape to dismiss. Pass `onVisibilityChange` and update each series'
`hidden` flag to control visibility from the host, including which rows and
series go into an editable report. The plot never changes the source arrays.

Use `stacked` for separate positive and negative stacks, `horizontal` for ranked
bars, and `colors` on a bar series for per-row highlights. For numeric lines,
pass ordered finite `x` coordinates and `fitValues` to focus on the sampled
extent. Missing values break the line. `domain` expands to include observations.
Theme the readout with `--gk-tooltip-bg` and `--gk-tooltip-fg`. For an independent
geometry consumer, import `cartesianLayout` from `@ahzs645/graph-kit/cartesian`.

### Bars and bins from a table

`table-chart` groups the rows of a table by one field, or counts a numeric field in bins. The result
can go to a live plot, to a printed figure or to your own drawing.

```tsx
import { chartData, shareOf, tableSeries } from '@ahzs645/graph-kit/table-chart'
import { tableFigure } from '@ahzs645/graph-kit/table-figure'
import { renderChartSvg } from '@ahzs645/graph-kit/report'

const rows = [
  { id: '1', values: { SPECIES: 'Pine', HA: 1.1 } },
  { id: '2', values: { SPECIES: 'Spruce', HA: 2.5 } },
  { id: '3', values: { SPECIES: 'Pine', HA: 2.2 } },
]
const chart = {
  type: 'bar', category: 'SPECIES', aggregation: 'sum', fields: ['HA'],
  bins: null, nulls: false, sort: 'x-asc', interval: null, minimum: null, maximum: null,
} as const
const data = chartData(chart, rows) // Pine 3.3 from rows 1 and 3, Spruce 2.5 from row 2

<CartesianPlot label="Area" width={480} height={240} {...tableSeries(data, { names: { HA: 'Area (ha)' } })} />
const svg = renderChartSvg(tableFigure(chart, data, { names: { HA: 'Area (ha)' }, title: 'Area by species' }))
```

- `aggregation` is `count`, `sum`, `mean`, `min` or `max`, or `none` for a bar for each row. With several
  `fields` each category has a bar for each.
- `type: 'histogram'` counts the first of `fields`. `bins: null` picks a number by Sturges' rule, 32 at most.
  The last bin includes its upper edge.
- Each group has the `ids` of its rows, so pressing a bar can select them. `shareOf` gives the part of a bar
  that chosen rows make up, or `'some'` where a part has no meaning, as in a mean.
- Nothing is dropped unseen. `uncategorised` counts rows without a category (`nulls: true` gives them a bar),
  `empty` counts missing numbers, and `total` counts categories where there are more than `mostGroups` (100).
- `tableFigure` prints at most 64 categories and says so when there are more.
- `layoutOf` in `table-chart-layout` places bars, names, numbers and a legend in any size. The caller measures text.

### Linked timelines and XY plots

`interactive/Timeline` accepts sorted numeric rows, a series descriptor per field
and the measured width and height. Pass `range` and `onRange` for a controlled
window with drag, a full-series navigator and keyboard handles. A null range
restores the full set. Supply `xAxis.time` for UTC calendar ticks and format
the readout and navigator in the desired zone. Columns use `kind: 'bar'`,
`colorFor` and hatched missing intervals. Set `axis: 'right'` on a series for
a second scale. References can extend the automatic extent by explicit opt-in.
Bands and gradients are presentation layers.

For a wall display pass `interactive={false}`, which leaves out the tab stop,
pointer handling and readout, and a larger `axisStyle.fontSize`. The ticks thin
out and the margins grow with the type. `insets` replaces any margin; keep the
object stable between renders. `markers` are vertical lines such as the current
time. `pointsOnly` on a series draws samples without joining them, `opacity`
fades a series that is context for another, and `color` on an axis ties it to
the series it measures. Give several charts the same `cursor` and `onCursor` to
read them together, with `readout={false}` when the page prints the values.

Set `sparse` on series that have timestamps of their own, so that rows of the
others do not break the line, and `xDomain` for a window that reaches past the
readings. `curve: 'step'` holds each reading until the next, and `endPoint`
marks the latest one.

`alignedScale(extent, intervals)` from `interactive/alignedScale` returns a
round domain and its ticks. Use the same number of intervals for the left and
right axis and both sets of labels stand on the same grid lines.

For XY charts use `interactive/XY` (`LineBands` or `XYFrame`) with shared
`domain`, `insets`, width and height. `interactive/Scatter` exports
`ScatterLayer` for a high-DPI overlay with a coordinate index and original
typed observations. The host controls zoom and owns its reset button.
`interactive/geometry` contains the matching projection and zoom functions.

### Interactive charts and parity checks

Cartesian line categories span the plotting area. Bars retain their slots. Use the same `valueGutter` for related charts, `categoryGap` for label clearance and `headroom` for positive automatic line scales. Explicit domains, category ticks and physical distances stay under host control. `verticalGrid` and `activePoints` are optional on Cartesian and timeline charts. On an editable panel figure, `verticalGrid` and `zeroBaseline` travel in chart JSON and apply to preview and print. A fixed panel extent always wins.

Move over the plot or use the arrow keys. Tap or press Enter to pin a reading, Escape to dismiss. A selectable ranking still opens its item. In timelines with a navigator use + and − to zoom, Page Up and Page Down to pan and 0 to reset. Dragging a selection still sends inclusive source positions to linked views. Arrow keys traverse the visible samples on a focused scatter or line-band layer.

Run `npm test` for source, geometry, editor and print checks. After building, `node scripts/benchmark-interaction.mjs` measures screen path generation, range lookup and indexed inspection for up to 100,000 observations. Only dense linear screen paths and navigator previews use per-pixel extrema. The underlying series, null breaks, value inspection, exported data and print geometry retain their original resolution. `node scripts/benchmark.mjs` measures report rendering and page counts separately.
