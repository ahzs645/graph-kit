/** Portable, browser-independent report charts. */
import { isAnalysisKind, readAnalysis, type AnalysisFigure } from './analysis.js'
import { analysisArtwork } from './analysis-svg.js'
export { readAnalysis, analysisRows, analysisCsv } from './analysis.js'
export { gridLimits, panelGrid } from './analysis.js'
export type { AnalysisFigure, Grid, GridPanel, PlainFigure, Panels, Trace, Panel, Matrix, Boxes, Bins, Radar } from './analysis.js'
export { analysisArtwork } from './analysis-svg.js'
export { profileCursor } from './profile.js'
import { publicationArtwork, printed } from './publication-svg.js'
import { record, type ReportFont } from './report-core.js'
import { readDistribution, renderDistributionSvg, type DistributionChart } from './report-distribution.js'
import { readXYChart, renderXYChartSvg, type XYChart } from './report-xy.js'

export { markerShapes, moveSeries, seriesStyle, reportColors, reportDashes, reportLimits, renderSeriesLine } from './report-core.js'
export type { FrameOptions, ReportFont, MarkerShape, MarkerStyle, PlotBox, Point, SeriesStyle } from './report-core.js'
export { readXYChart, type XYChart, type ErrorBar, type XYSeries, type AxisLabel, type ChartAnnotation, type ChartShade, type Density, type Inset, type PointLabel, type SeriesDraw } from './report-xy.js'
export { paletteColor, palettes, type ColorScale, type Palette } from './report-color.js'
export { agreement, blandAltman, type Agreement, type AgreementResult } from './report-agreement.js'
export { boxCaption, boxFigure, pasteBoxes, summarizeBox, whiskerRules, type Whiskers } from './report-box.js'
export { parseTime, timeText } from './report-time.js'
export { labelSides, seriesDraws } from './report-xy.js'
export { distributionPoints, readDistribution, type DistributionChart, type DistributionSeries } from './report-distribution.js'
export { pasteColorValues, pasteXYSeries, parseBinValues, chartCsv } from './report-data.js'
export {
  crossPlot,
  isCrossPlot,
  isPublication,
  pageSettings,
  publicationFields,
  publicationFieldsFor,
  publicationFor,
  publicationTarget,
  publicationValue,
  readPublication,
} from './publication.js'
export type {
  Publication,
  PublicationAspect,
  PublicationChoice,
  PublicationField,
  PublicationLegend,
  PublicationPreset,
  PublicationTarget,
  ReferenceLine,
} from './publication.js'
export { fitBoxes, fitMethods, fitSpaces, fitStatistics, fitted, seriesFit } from './report-fit.js'
export type { FitLayer, FitMethod, FitResult, FitSpace, FitStatistic } from './report-fit.js'
export { plainText } from './rich-text.js'
export type ReportChart = XYChart | DistributionChart

export function readChart(input: unknown): ReportChart {
  return record(input).kind === 'distribution' ? readDistribution(input) : readXYChart(input)
}

export type Figure = ReportChart | AnalysisFigure
export function readFigure(input: unknown): Figure {
  return isAnalysisKind(record(input).kind) ? readAnalysis(input) : readChart(input)
}

export function renderChartSvg(input: unknown, font?: ReportFont): string {
  if (isAnalysisKind(record(input).kind)) return analysisArtwork(input, font).svg
  const chart = readChart(input)
  if (printed(chart)) return publicationArtwork(chart, font).svg
  return record(input).kind === 'distribution' ? renderDistributionSvg(input, font) : renderXYChartSvg(input, font)
}

export function svgDataUrl(svg: string): string {
  return svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : ''
}

export function chartDataUrl(input: unknown): string {
  return svgDataUrl(renderChartSvg(input))
}
