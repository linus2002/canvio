import { filters } from 'fabric'
import type { ImageAdjustments } from '@/types'
import { SharpenFilter, colorFilter } from './AdjustFilter'
import { CutFilter } from './cut'
import { detailOf, finishOf, gaussOf, motionOf, outlineOf, warpOf, type Frame } from './effects'

type AnyFilter = filters.BaseFilter<string>

/** Everything a photo goes through, in order. Steps that would change nothing are left out. */
export function filtersFor(a: ImageAdjustments, size: { width: number; height: number }, frame?: Frame, cut?: string): AnyFilter[] {
  const steps = [colorFilter(a), detailOf(a), new SharpenFilter({ amount: a.sharpness })] as unknown as { isNeutralState(): boolean }[]
  const blur = a.blur > 0 ? [new filters.Blur({ blur: a.blur * 0.5 })] : []
  const late = [...gaussOf(a, size), motionOf(a, size), ...(cut ? [new CutFilter({ assetId: cut })] : []), warpOf(a), finishOf(a, frame), outlineOf(a)] as unknown as { isNeutralState(): boolean }[]
  return [...steps.filter((f) => !f.isNeutralState()), ...blur, ...late.filter((f) => !f.isNeutralState())] as AnyFilter[]
}
