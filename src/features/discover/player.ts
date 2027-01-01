import { useSyncExternalStore } from 'react'
import { toast } from '@/stores/ui'
import type { Found } from './types'

/* One sound at a time, for trying out what was found. */

let audio: HTMLAudioElement | null = null, playing: string | null = null, url: string | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())

export function stopSound(): void {
  audio?.pause()
  audio = null
  if (url) URL.revokeObjectURL(url)
  url = playing = null
  tell()
}
export async function playSound(f: Found): Promise<void> {
  const again = playing === f.id
  stopSound()
  if (again) return
  playing = f.id
  tell()
  try {
    let src = f.preview ?? f.file!
    if (src.startsWith('sound:')) { const blob = await (await import('./sounds')).soundFile(src.slice(6)); if (playing !== f.id) return; src = url = URL.createObjectURL(blob) }
    const a = audio = new Audio(src)
    a.onended = stopSound
    await a.play()
  } catch { if (playing === f.id) { stopSound(); toast('This sound cannot be played here', 'error') } }
}
export const usePlaying = (): string | null => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => playing)
export const clock = (s?: number): string => (s === undefined ? '' : s < 1 ? 'Under 1 s' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`)
