import type { ImageAdjustments } from '@/types'

const clip = (v: number, most: number) => Math.round(Math.min(most, Math.max(-most, v)) * 100) / 100

/**
 * Settings that even out a photo, from how its brightness and colours are spread. They are ordinary settings that can
 * be seen and changed. Careful on purpose: a photo that is already fine is left nearly alone.
 */
export function autoAdjust(data: Uint8ClampedArray): Pick<ImageAdjustments, 'exposure' | 'contrast' | 'shadows' | 'highlights' | 'temperature' | 'tint' | 'vibrance'> {
  const hist = new Uint32Array(256)
  let n = 0, R = 0, G = 0, B = 0, near = 0, spread = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const r = data[i], g = data[i + 1], b = data[i + 2], l = r * 0.2126 + g * 0.7152 + b * 0.0722, far = Math.max(r, g, b) - Math.min(r, g, b)
    hist[Math.round(l)]++; n++; spread += far
    // Only the pale colours say what the light was like. A red wall does not mean a red lamp.
    if (far < 60 && l > 30 && l < 235) { R += r; G += g; B += b; near++ }
  }
  const none = { exposure: 0, contrast: 0, shadows: 0, highlights: 0, temperature: 0, tint: 0, vibrance: 0 }
  if (!n) return none
  const at = (share: number) => { let sum = 0; for (let i = 0; i < 256; i++) { sum += hist[i]; if (sum >= n * share) return i / 255 } return 1 }
  const low = at(0.01), mid = at(0.5), high = at(0.99)
  // A plain area has no range to stretch.
  if (high - low < 0.08) return none
  const exposure = clip(Math.log2(Math.min(0.96 / high, 0.47 / Math.max(0.06, mid)) || 1) * 0.6, 0.7), range = (high - low) * 2 ** exposure
  const cast = near > n * 0.05 ? { temperature: clip(((B - R) / near / 255) / 0.36, 0.35), tint: clip(((G - (R + B) / 2) / near / 255) / 0.22 * 0.8, 0.3) } : { temperature: 0, tint: 0 }
  return { exposure, contrast: clip(range < 0.9 ? (0.9 / range - 1) * 0.5 : 0, 0.4), shadows: clip(mid < 0.35 ? (0.35 - mid) * 1.2 : 0, 0.35), highlights: clip(at(0.9) * 2 ** exposure > 0.95 ? -0.2 : 0, 0.3), ...cast, vibrance: clip(spread / n < 50 ? 0.25 : 0.1, 0.3) }
}
