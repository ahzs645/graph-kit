const meta = { version: 1, options: { title: 'Survey' } }
const pts = (n) => Array.from({ length: n }, (_, x) => ({ x, y: x === 2 ? null : Math.sin(x / 8), range: [-1, 1] }))
const labels = Array.from({ length: 24 }, (_, i) => 'Site ' + (i + 1))
export const charts = {
  box: {
    ...meta,
    kind: 'box',
    unit: 'm',
    boxes: labels.map((label, i) => ({
      label,
      summary: { n: 7, min: i, q1: i + 1, median: i + 2, q3: i + 3, max: i + 4 },
    })),
  },
  matrix: {
    ...meta,
    kind: 'matrix',
    unit: '°C',
    columns: ['A', 'B', 'C'],
    rows: labels,
    cells: labels.map((_, i) => [i, null, -i]),
  },
  panels: {
    ...meta,
    kind: 'panels',
    xLabel: 'Day',
    panels: [
      { label: 'Temperature', unit: '°C', series: [{ name: 'Central', band: 'Range', points: pts(6) }] },
      {
        label: 'Calibration',
        unit: 'm',
        series: [{ name: 'Standard', band: 'Range', marksOnly: true, points: pts(4) }],
      },
    ],
  },
  histogram: {
    ...meta,
    kind: 'histogram',
    unit: 'Observations',
    bins: [
      { from: 0, to: 1, count: 0 },
      { from: 1, to: 2, count: 5 },
    ],
    below: 0,
    above: 0,
    missing: 1,
  },
  radar: {
    ...meta,
    kind: 'radar',
    axes: ['A', 'B', 'C'].map((label) => ({ label })),
    series: [{ name: 'North', values: [0, 0.5, 1] }],
  },
  bars: {
    ...meta,
    kind: 'xy',
    series: [
      {
        name: 'Hours',
        points: [
          [0, 10],
          [1, 20],
        ],
      },
    ],
    options: {
      view: 'bar',
      width: 900,
      height: 410,
      categories: ['Build', 'Review'],
      dataLabels: true,
      legend: 'bottom',
    },
  },
}
export function workload(n) {
  return {
    ...charts.panels,
    panels: [
      {
        label: 'Sample',
        unit: 'm',
        series: Array.from({ length: 3 }, (_, i) => ({ name: 'Series ' + i, points: pts(n), band: 'Range' })),
      },
    ],
  }
}
