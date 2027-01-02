import { useLibrary } from '@/stores/library'
import type { Asset, PhotoVersion } from '@/types'

/** What a photo looked like before each edit, newest first. Every edited picture remembers the one it came from. */
export function versionsOf(assetId: string, cut: string | undefined, assets: Asset[] = useLibrary.getState().assets): PhotoVersion[] {
  const by = new Map(assets.map((a) => [a.id, a])), out: PhotoVersion[] = []
  for (let now: { assetId: string; cut?: string } = { assetId, cut }; out.length < 40;) {
    const last = [now.cut && by.get(now.cut)?.before, by.get(now.assetId)?.before].filter((v): v is PhotoVersion => !!v).sort((a, b) => b.at - a.at)[0]
    if (!last || (out.length && last.at >= out.at(-1)!.at) || !by.has(last.assetId)) break
    out.push(last); now = last
  }
  return out
}
