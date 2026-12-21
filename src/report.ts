/** Portable, browser-independent report charts. */
import { record } from './report-core.js'
import { readDistribution, renderDistributionSvg, type DistributionChart } from './report-distribution.js'
import { readXYChart, renderXYChartSvg, type XYChart } from './report-xy.js'

export { moveSeries, seriesStyle, reportColors, reportDashes, reportLimits, renderSeriesLine } from './report-core.js'
export type { FrameOptions, PlotBox, Point, SeriesStyle } from './report-core.js'
export { readXYChart, type XYChart, type XYSeries } from './report-xy.js'
export { distributionPoints, readDistribution, type DistributionChart, type DistributionSeries } from './report-distribution.js'
export { pasteXYSeries, parseBinValues, chartCsv } from './report-data.js'
export type ReportChart = XYChart | DistributionChart

export function readChart(input: unknown): ReportChart {
  return record(input).kind === 'distribution' ? readDistribution(input) : readXYChart(input)
}

export function renderChartSvg(input: unknown): string {
  return record(input).kind === 'distribution' ? renderDistributionSvg(input) : renderXYChartSvg(input)
}

export function svgDataUrl(svg: string): string {
  return svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : ''
}

export function chartDataUrl(input: unknown): string {
  return svgDataUrl(renderChartSvg(input))
}
