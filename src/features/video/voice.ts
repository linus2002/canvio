import { pickMime, whyNot } from '@/features/recording/support'
import { saveAsset } from '@/services/assets'
import { report } from '@/services/problems'
import { addAssets, useLibrary } from '@/stores/library'
import { toast } from '@/stores/ui'
import type { VideoAudio } from '@/types'
import { uid } from '@/utils'
import { audioFrom } from './make'
import { useWatching, usePlayback } from './player'
import { settle } from './rows'
import { change, getPlayer, undo, useVideo } from './store'

/* Speaking over a video while it plays. The microphone is only on between the press on record and the end of the take. */

export interface Mic { id: string; name: string }
export interface VoiceOptions {
  mic: string
  /** The video is heard meanwhile. Without headphones it would end up in the recording. */
  hear: boolean
  onMics: (list: Mic[], used: string) => void
  onCount: (left: number) => void
  onStart: () => void
  onLevel: (peak: number) => void
  onSaving: () => void
  /** Everything is switched off again. */
  onEnd: () => void
}
export interface Take { /** Keeps what was said. */ stop: () => void; cancel: () => void }

const COUNT = 3
/** How much of the recording came before the video moved. That part is cut off, so words stay with the picture. */
export const lead = (since: number, moved: number): number => Math.max(0, since - moved)

/** Gives back null when the microphone did not start; why is shown to the user. */
export async function recordVoice(o: VoiceOptions): Promise<Take | null> {
  let s: MediaStream
  try { s = await navigator.mediaDevices.getUserMedia({ audio: { ...(o.mic ? { deviceId: { exact: o.mic } } : {}), echoCancellation: o.hear, noiseSuppression: true } }) } catch (e) { toast(whyNot(e, 'microphone') ?? 'The microphone could not be started.', 'error'); return null }
  const used = s.getAudioTracks()[0], all = await navigator.mediaDevices.enumerateDevices().catch(() => [])
  o.onMics(all.filter((d) => d.kind === 'audioinput' && d.deviceId).map((d, i) => ({ id: d.deviceId, name: d.label || `Microphone ${i + 1}` })), used.getSettings().deviceId ?? '')

  const project = useVideo.getState().id, player = getPlayer(), before = { muted: usePlayback.getState().muted, ...useWatching.getState() }
  const ctx = new AudioContext(), ear = ctx.createAnalyser(), heard = new Float32Array(ear.fftSize)
  ctx.createMediaStreamSource(s).connect(ear)
  let raf = 0, over = false, keep = false, recorder: MediaRecorder | null = null, off = () => undefined as void
  const listen = () => { ear.getFloatTimeDomainData(heard); o.onLevel(heard.reduce((a, b) => Math.max(a, Math.abs(b)), 0)); raf = requestAnimationFrame(listen) }
  listen()
  const release = () => {
    if (over) return
    over = true
    cancelAnimationFrame(raf)
    off()
    s.getTracks().forEach((t) => t.stop())
    void ctx.close()
    player?.pause()
    player?.mute(before.muted)
    useWatching.setState({ rate: before.rate, loop: before.loop })
  }
  const end = (k: boolean) => { if (over) return; keep = k; if (recorder?.state === 'recording') recorder.stop(); else { release(); o.onEnd() } }
  used.addEventListener('ended', () => end(true))

  void (async () => {
    for (let n = COUNT; n > 0 && !over; n--) { o.onCount(n); await new Promise((r) => setTimeout(r, 1000)) }
    if (over) return
    const mime = pickMime('audio'), pieces: Blob[] = [], { time } = usePlayback.getState(), plays = !!player && time < player.length - 0.05
    let since = 0, skip = 0, known = false
    const r = (recorder = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 128_000 }))
    r.ondataavailable = (e) => { if (e.data.size) pieces.push(e.data) }
    r.onerror = () => end(true)
    r.onstart = () => {
      since = performance.now()
      o.onStart()
      if (!plays) return
      useWatching.setState({ rate: 1, loop: false })
      player.mute(!o.hear)
      off = usePlayback.subscribe((p) => {
        if (!known && p.playing && p.time > time) { known = true; skip = lead((performance.now() - since) / 1000, p.time - time) }
        // Pausing the video ends the take. Speaking on after its last picture is fine.
        if (!p.playing && p.time < player.length - 0.05) end(true)
      })
      player.play()
    }
    r.onstop = () => { release(); if (!keep || !pieces.length) { o.onEnd(); return } o.onSaving(); void put(new Blob(pieces, { type: r.mimeType }), r.mimeType, project, time, skip).finally(o.onEnd) }
    r.start(1000)
  })()
  return { stop: () => end(true), cancel: () => end(false) }
}

async function put(raw: Blob, mime: string, project: string, at: number, skip: number): Promise<void> {
  try {
    const { tidyFile } = await import('@/features/recording/finish'), f = await tidyFile(raw, mime)
    if (f.duration - skip < 0.3) { toast('That was too short to keep'); return }
    const n = useLibrary.getState().assets.filter((a) => a.name.startsWith('Voice-over ')).length + 1, now = Date.now()
    const a = await saveAsset({ id: uid(), name: `Voice-over ${n}`, type: 'audio', mime: f.mime, size: f.blob.size, duration: f.duration, source: 'made', createdAt: now, updatedAt: now, blob: f.blob })
    addAssets([a])
    const { id, doc } = useVideo.getState()
    if (id !== project) { toast(`${a.name} is in your library`); return }
    const item: VideoAudio = { ...audioFrom(a, at), in: skip, volume: 1 }
    change(settle({ ...doc, audio: [...doc.audio, item] }, item.id), { type: 'audio', id: item.id })
    toast('Your voice is on the timeline', 'success', { label: 'Undo', run: undo })
  } catch (e) { report('recording', e); toast('The recording could not be saved. Try again.', 'error') }
}
