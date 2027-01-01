/* Small sound effects, worked out from formulas instead of recordings. They are CANVIO's own, free for any use. */

const RATE = 44_100
type Voice = (t: number, noise: () => number) => number
const sine = (f: number, t: number) => Math.sin(2 * Math.PI * f * t)
const fall = (t: number, speed: number) => Math.exp(-t * speed)
/** A rising or falling tone needs its phase added up, or it would warble. */
const sweep = (from: number, to: number, time: number, t: number) => Math.sin(2 * Math.PI * (from * t + ((to - from) * t * t) / (2 * time)))
const chord = (notes: number[], gap: number, t: number, speed: number) => notes.reduce((s, f, i) => (t < i * gap ? s : s + sine(f, t - i * gap) * fall(t - i * gap, speed) + 0.25 * sine(f * 2, t - i * gap) * fall(t - i * gap, speed * 1.6)), 0) / notes.length

/** Noise with the high part taken off. The closer to 0, the darker. */
const dark = () => { let a = 0; return (x: number, k: number) => (a += k * (x - a)) }
type Group = 'transition' | 'notification' | 'ambient'
export const SOUNDS: { id: string; name: string; tags: string; seconds: number; group?: Group; voice: () => Voice }[] = [
  { id: 'click', name: 'Soft click', tags: 'button tap mouse interface', seconds: 0.12, voice: () => (t) => sine(1800, t) * fall(t, 90) + 0.5 * sine(600, t) * fall(t, 60) },
  { id: 'pop', name: 'Pop', tags: 'bubble appear cartoon', seconds: 0.22, voice: () => (t) => sweep(280, 900, 0.12, Math.min(t, 0.12)) * fall(t, 26) },
  { id: 'whoosh', group: 'transition', name: 'Whoosh', tags: 'transition swipe air swoosh', seconds: 0.8, voice: () => { let a = 0; return (t, r) => { const k = 0.04 + 0.3 * Math.sin(Math.PI * t / 0.8) ** 2; a += k * (r() - a); return a * 2.4 * Math.sin(Math.PI * t / 0.8) ** 2 } } },
  { id: 'chime', group: 'notification', name: 'Chime', tags: 'bell notification success bright', seconds: 1.8, voice: () => (t) => chord([880, 1174.7, 1760], 0.09, t, 3) },
  { id: 'success', group: 'notification', name: 'Success', tags: 'win achievement positive complete', seconds: 1.4, voice: () => (t) => chord([523.3, 659.3, 784, 1046.5], 0.11, t, 4) },
  { id: 'error', group: 'notification', name: 'Error', tags: 'wrong fail warning negative', seconds: 0.5, voice: () => (t) => Math.sign(sine(t < 0.18 ? 196 : 147, t)) * 0.4 * fall(t % 0.2, 7) },
  { id: 'bell', group: 'notification', name: 'Bell', tags: 'ring alert school call', seconds: 2.4, voice: () => (t) => [1, 2.4, 3, 4.5, 5.33].reduce((s, m, i) => s + (sine(420 * m, t) * fall(t, 1.6 + i * 1.4)) / (i + 1.4), 0) * 0.7 },
  { id: 'typing', name: 'Typing', tags: 'keyboard computer office writing', seconds: 1.6, voice: () => { const at = [0, 0.13, 0.24, 0.41, 0.52, 0.66, 0.83, 0.92, 1.08, 1.19, 1.36]; return (t, r) => at.reduce((s, a, i) => (t < a || t > a + 0.05 ? s : s + r() * fall(t - a, 130) + 0.4 * sine(1100 + i * 37, t - a) * fall(t - a, 110)), 0) } },
  { id: 'heartbeat', name: 'Heartbeat', tags: 'heart health medical pulse', seconds: 2, voice: () => (t) => [0, 0.28, 1, 1.28].reduce((s, a, i) => (t < a ? s : s + sine(i % 2 ? 48 : 58, t - a) * fall(t - a, 13) * (i % 2 ? 0.7 : 1)), 0) },
  { id: 'rain', group: 'ambient', name: 'Rain', tags: 'weather nature water ambience', seconds: 6, voice: () => { let a = 0; return (t, r) => { a += 0.5 * (r() - a); return (a * 0.35 + (Math.abs(r()) > 0.9994 ? r() * 0.8 : 0)) * Math.min(1, t, 6 - t) } } },
  { id: 'waves', group: 'ambient', name: 'Sea waves', tags: 'ocean beach nature water relax ambience', seconds: 8, voice: () => { let a = 0; return (t, r) => { a += 0.12 * (r() - a); return a * 2 * (0.25 + 0.75 * Math.sin(Math.PI * (t % 4) / 4) ** 2) * Math.min(1, t, 8 - t) } } },
  { id: 'countdown', name: 'Countdown beeps', tags: 'timer start race clock', seconds: 3.6, voice: () => (t) => { const k = Math.min(3, Math.floor(t)), d = t - k; return sine(k === 3 ? 1320 : 880, d) * (d < (k === 3 ? 0.5 : 0.16) ? 0.7 : 0) } },
  { id: 'camera', name: 'Camera shutter', tags: 'photo click picture', seconds: 0.35, voice: () => (t, r) => r() * (fall(t, 60) + (t > 0.13 ? fall(t - 0.13, 45) : 0)) * 0.8 },
  { id: 'coin', name: 'Coin', tags: 'money game pay cash', seconds: 0.7, voice: () => (t) => Math.sign(sine(t < 0.08 ? 988 : 1319, t)) * 0.3 * (t < 0.08 ? 1 : fall(t - 0.08, 6)) },
  { id: 'rise', group: 'transition', name: 'Rising sweep', tags: 'transition riser build up tension cinematic', seconds: 2, voice: () => { const f = dark(); return (t, r) => (f(r(), 0.03 + 0.3 * (t / 2) ** 2) * 1.6 + 0.3 * sweep(120, 900, 2, t)) * (t / 2) ** 1.6 } },
  { id: 'drop', group: 'transition', name: 'Falling sweep', tags: 'transition down fall drop cinematic', seconds: 1.6, voice: () => { const f = dark(); return (t, r) => (f(r(), 0.3 * (1 - t / 1.6) ** 2 + 0.02) + 0.5 * sweep(700, 60, 1.6, t)) * fall(t, 1.6) } },
  { id: 'swipe', group: 'transition', name: 'Quick swipe', tags: 'transition swipe slide fast', seconds: 0.35, voice: () => { const f = dark(); return (t, r) => f(r(), 0.1 + t) * Math.sin((Math.PI * t) / 0.35) ** 2 * 2 } },
  { id: 'impact', group: 'transition', name: 'Deep impact', tags: 'transition hit boom cinematic trailer', seconds: 2.2, voice: () => { const f = dark(); return (t, r) => sweep(110, 38, 0.5, Math.min(t, 0.5)) * fall(t, 2.4) + f(r(), 0.08) * fall(t, 9) * 1.6 } },
  { id: 'shimmer', group: 'transition', name: 'Shimmer', tags: 'transition magic sparkle glitter', seconds: 1.8, voice: () => (t) => chord([1568, 1976, 2349, 2637, 3136, 3951], 0.06, t, 4) },
  { id: 'glitch', group: 'transition', name: 'Digital glitch', tags: 'transition glitch error technology', seconds: 0.7, voice: () => (t, r) => { const k = Math.floor(t * 28); return (k * 7) % 5 < 3 ? Math.sign(sine(180 + ((k * 271) % 900), t)) * 0.35 + (k % 4 === 0 ? r() * 0.5 : 0) : 0 } },
  { id: 'page', group: 'transition', name: 'Page turn', tags: 'transition paper book page', seconds: 0.6, voice: () => { const f = dark(); return (t, r) => (r() - f(r(), 0.2)) * (Math.sin((Math.PI * t) / 0.6) ** 3 * 0.7 + (t > 0.42 ? fall(t - 0.42, 40) : 0)) } },
  { id: 'ping', group: 'notification', name: 'Message ping', tags: 'notification message alert phone', seconds: 0.9, voice: () => (t) => chord([1318.5, 1760], 0.08, t, 6) },
  { id: 'knock', group: 'notification', name: 'Soft knock', tags: 'notification wood knock door', seconds: 0.6, voice: () => (t) => [0, 0.16].reduce((s, a) => (t < a ? s : s + (sine(420, t - a) + 0.5 * sine(910, t - a)) * fall(t - a, 42)), 0) },
  { id: 'marimba', group: 'notification', name: 'Marimba call', tags: 'notification ringtone phone call wood', seconds: 1.6, voice: () => (t) => [784, 988, 1175, 988].reduce((s, f, i) => { const d = t - i * 0.17; return d < 0 ? s : s + (sine(f, d) + 0.3 * sine(f * 4, d) * fall(d, 20)) * fall(d, 8) }, 0) },
  { id: 'reminder', group: 'notification', name: 'Reminder', tags: 'notification calendar alert gentle', seconds: 1.6, voice: () => (t) => chord([659.3, 880, 659.3, 880], 0.22, t, 5) },
  { id: 'wind', group: 'ambient', name: 'Wind', tags: 'ambient ambience nature weather storm', seconds: 8, voice: () => { const f = dark(), g = dark(); return (t, r) => { const gust = 0.55 + 0.45 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1); return g(f(r(), 0.03 + 0.05 * gust), 0.3) * 6 * gust * Math.min(1, t, 8 - t) } } },
  { id: 'crickets', group: 'ambient', name: 'Crickets at night', tags: 'ambient ambience nature night summer insects', seconds: 8, voice: () => (t) => [[4300, 0, 0.9], [4720, 0.4, 1.3], [3900, 0.75, 1.7]].reduce((s, [f, a, every]) => { const d = (t + a) % every; return d > 0.32 ? s : s + sine(f, t) * Math.max(0, Math.sin(2 * Math.PI * 28 * d)) * Math.sin((Math.PI * d) / 0.32) * 0.4 }, 0) * Math.min(1, t, 8 - t) },
  { id: 'fire', group: 'ambient', name: 'Crackling fire', tags: 'ambient ambience campfire warm cosy', seconds: 8, voice: () => { const f = dark(); let pop = 0; return (t, r) => { if (Math.abs(r()) > 0.9993) pop = 1; pop *= 0.994; return (f(r(), 0.05) * 1.4 + r() * pop * 0.9) * Math.min(1, t, 8 - t) } } },
  { id: 'pad', group: 'ambient', name: 'Calm pad', tags: 'ambient ambience music relax background corporate', seconds: 10, voice: () => (t) => [220, 277.2, 329.6, 415.3].reduce((s, f, i) => s + (sine(f, t) + sine(f * 1.003, t) + 0.3 * sine(f / 2, t)) * (0.7 + 0.3 * Math.sin(t * (0.4 + i * 0.13) + i)), 0) * 0.12 * Math.min(1, t / 2, (10 - t) / 2) },
  { id: 'space', group: 'ambient', name: 'Deep space', tags: 'ambient ambience drone cinematic science', seconds: 10, voice: () => { const f = dark(); return (t, r) => (sine(55, t) + 0.6 * sine(82.6, t) + 0.4 * sine(110.4, t) * Math.sin(t * 0.5) + f(r(), 0.01) * 4) * 0.4 * Math.min(1, t / 2, (10 - t) / 2) } },
]

/** A WAV file of the sound. */
export function soundFile(id: string): Blob {
  const s = SOUNDS.find((x) => x.id === id)!, n = Math.round(s.seconds * RATE), voice = s.voice(), out = new Float32Array(n)
  let seed = 7, peak = 0.01
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
  for (let i = 0; i < n; i++) { out[i] = voice(i / RATE, noise); peak = Math.max(peak, Math.abs(out[i])) }
  const v = new DataView(new ArrayBuffer(44 + n * 2)), put = (at: number, text: string) => [...text].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  put(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, (out[i] / peak) * 0.8 * 32767 * Math.min(1, (n - i) / 300), true)
  return new Blob([v.buffer], { type: 'audio/wav' })
}
