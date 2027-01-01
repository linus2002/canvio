import type { FabricObject } from 'fabric'
import { svgToObject } from '@/editor/canvas/render'
import { ensureFonts } from '@/services/fonts'
import type { ChartSpec } from '@/types'
import { chartSvg } from './chartSvg'

export * from './chartSvg'

export async function chartObject(spec: ChartSpec): Promise<FabricObject> {
  await ensureFonts(['400', '500', '600'].map((weight) => ({ family: 'Poppins', weight, style: 'normal', text: 'Aa0' })))
  const o = await svgToObject(chartSvg(spec), spec.width)
  // The drawn content can be narrower than the box, so undo the width fit.
  o.set({ scaleX: 1, scaleY: 1, kind: 'chart', chart: spec } as object)
  o.setCoords()
  return o
}
