/* What this browser can record, and what to say when it cannot. */

export interface Support { screen: boolean; camera: boolean; recorder: boolean; secure: boolean; floating: boolean }
export function support(): Support {
  const m = navigator.mediaDevices as MediaDevices | undefined
  return { secure: isSecureContext, recorder: typeof MediaRecorder !== 'undefined', screen: !!m && 'getDisplayMedia' in m, camera: !!m?.getUserMedia, floating: 'documentPictureInPicture' in window }
}

/** VP9 keeps small letters sharp and copes with a window that changes size. Safari only writes MP4. */
const VIDEO = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4']
const AUDIO = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
/** Without sound the type must not promise any: Firefox then waits for it, writes nothing and never stops. */
const SILENT = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1.42E01F', 'video/mp4']
export const pickMime = (kind: 'video' | 'audio' | 'silent', can: (t: string) => boolean = (t) => MediaRecorder.isTypeSupported(t)): string | undefined => ({ video: VIDEO, audio: AUDIO, silent: SILENT })[kind].find(can)

export type QualityId = 'light' | 'good' | 'sharp'
export const QUALITIES: { id: QualityId; name: string; hint: string; edge: number; fps: number; /** Megabits per second for a full HD picture. */ rate: number }[] = [
  { id: 'light', name: 'Small files', hint: 'Up to 1280 pixels wide, 24 pictures a second', edge: 1280, fps: 24, rate: 2.5 },
  { id: 'good', name: 'Good', hint: 'Up to 1920 pixels wide, 30 pictures a second', edge: 1920, fps: 30, rate: 6 },
  { id: 'sharp', name: 'Sharpest', hint: 'As large as your screen, 60 pictures a second. Needs a fast computer', edge: 3840, fps: 60, rate: 14 },
]
export const qualityOf = (id: QualityId) => QUALITIES.find((q) => q.id === id)!

const WHERE = 'Click the icon at the left of the address bar to change that, then try again.'
/** Why a camera, microphone or screen did not start, in words. Null when the person simply closed the window that asks. */
export function whyNot(e: unknown, what: 'screen' | 'camera' | 'microphone'): string | null {
  const name = e instanceof DOMException || e instanceof Error ? e.name : ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    if (what === 'screen') return /system/i.test((e as Error).message) ? 'Your computer does not let this browser record the screen. Allow it in the privacy settings of your system, then restart the browser.' : null
    return `This browser may not use your ${what}. ${WHERE}`
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No ${what} was found. Connect one and try again.`
  if (name === 'NotReadableError' || name === 'AbortError') return `The ${what} is busy. Close other programs that use it and try again.`
  return `The ${what} could not be started.`
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`
}
/** Seconds that still fit. Finishing needs room for a second copy, and some is always left for the rest of CANVIO. */
export const timeLeft = (free: number, unfinished: number, bytesPerSecond: number): number => (bytesPerSecond > 0 ? Math.max(0, (free - unfinished - 100 * 1024 * 1024) / (bytesPerSecond * 2)) : Infinity)
