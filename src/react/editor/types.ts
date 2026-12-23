import type { XYChart } from '../../report.js'

export type Editable = { chart: XYChart; onChange: (chart: XYChart) => void }
