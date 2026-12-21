# GraphKit

GraphKit provides TypeScript statistics, plot geometry and SVG renderers for scientific charts. The first consumer is [Aethmodular](https://github.com/ahzs645/aethmodular). The original implementations and numerical regression tests come from [its gallery at 0824eae1](https://github.com/ahzs645/aethmodular/tree/0824eae142cb43ea0d25b54a99f530cf270d1b0b/gallery/app).

## Use the package

This repository is distributed by Git commit. Link it as a local package with a file dependency on `@ahzs645/graph-kit`. Use Node 22 or newer, install with `npm ci` in this directory, then run `npm test`. This builds ESM and TypeScript declarations under `dist/` and runs the numerical and rendering tests. Use `npm run build` to recompile after editing. A bundler consuming a local symlink should deduplicate React, React DOM and D3.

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
| `format`, `fitLabel`, `timeTicks`, `theme` | Numbers, labels, measurement, time axes, paired display and print colours |
| `react/Axes`, `react/CategoryAxis`, `react/RefLines` | Fitted ticks and labels, grid, agreement lines, bands and markers |
| `react/ScatterMark`, `react/ScatterLayer`, `react/HitLayer` | Point shapes, focus and pin overlays, nearest-point lookup and pointer events |
| `react/SweepPlot`, `react/IntervalStrip` | Lines, steps, bars, intervals and grouped forest plots |
| `react/HeatMatrix`, `react/HeatCell` | Matrix layout, accessible hover and keyboard navigation, cell labels |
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

## Portable report charts

`@ahzs645/graph-kit/report` is a standalone TypeScript module for saved figures. It works in a worker, browser or Node process. It has no React or DOM imports.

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
