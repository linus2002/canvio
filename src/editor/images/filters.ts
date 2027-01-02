import { filters } from 'fabric'
import type { ImageAdjustments } from '@/types'
import { CutFilter } from './cut'
import { colorFilter, detailFilter, finishFilter, gaussFilters, motionFilter, outlineFilter, sharpenFilter, warpFilter } from './effects'
import type { Frame } from './specs'

type AnyFilter = filters.BaseFilter<string>

/** Everything a photo goes through, in order. Steps that would change nothing are left out. */
export function filtersFor(a: ImageAdjustments, size: { width: number; height: number }, frame?: Frame, cut?: string): AnyFilter[] {
  const steps = [colorFilter(a), detailFilter(a), sharpenFilter(a)] as unknown as { isNeutralState(): boolean }[]
  const blur = a.blur > 0 ? [new filters.Blur({ blur: a.blur * 0.5 })] : []
  const late = [...gaussFilters(a, size), motionFilter(a, size), ...(cut ? [new CutFilter({ assetId: cut })] : []), warpFilter(a), finishFilter(a, frame), outlineFilter(a)] as unknown as { isNeutralState(): boolean }[]
  return [...steps.filter((f) => !f.isNeutralState()), ...blur, ...late.filter((f) => !f.isNeutralState())] as AnyFilter[]
}
