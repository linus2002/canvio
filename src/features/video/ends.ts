import type { Asset, BrandKit, VideoDoc, VideoOverlay, VideoTrack } from '@/types'
import { uid } from '@/utils'
import { readableOn } from '@/utils/color'
import { colorClip } from './make'

/* A card at the start or the end of a video, in the colours, fonts and with the logo of the brand when there is one. */

export const CARD_SECONDS = 3
export function endCard(kind: 'intro' | 'outro', title: string, kit: BrandKit | undefined, logo: Asset | undefined, frame: { width: number; height: number }): VideoDoc {
  const color = kit?.roles.primary[0] ?? kit?.colors[0] ?? '#4b00a8', tall = (logo?.height ?? 1) / (logo?.width ?? 1), face = { fontFamily: kit?.fonts.heading ?? 'Poppins', fontWeight: kit?.weights.heading ?? 700 }
  const tracks: VideoTrack[] = [{ id: uid(), kind: 'text', name: 'Title' }], base = { start: 0, end: CARD_SECONDS, opacity: 1, exit: 'fade' as const }
  // As wide as fits under a third of the height.
  const width = Math.min(0.3, (0.3 * frame.height) / tall / frame.width)
  const overlays: VideoOverlay[] = [{ ...base, id: uid(), kind: 'text', track: tracks[0].id, role: 'title', text: kind === 'intro' ? title : 'Thank you for watching', x: 0.5, y: logo ? 0.66 : 0.5, width: 0.84, effect: 'rise', ...face, fontSize: 84, align: 'center', color: readableOn(color) }]
  if (logo) { tracks.push({ id: uid(), kind: 'image', name: 'Logo' }); overlays.push({ ...base, id: uid(), kind: 'image', track: tracks[1].id, assetId: logo.id, name: logo.name, x: 0.5, y: 0.34, width, ratio: tall, effect: 'fade' }) }
  return { background: color, clips: [{ ...colorClip(color), name: kind === 'intro' ? 'Intro' : 'Outro', out: CARD_SECONDS, sourceDuration: CARD_SECONDS }], overlays, audio: [], tracks }
}
