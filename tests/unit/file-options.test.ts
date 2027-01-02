import { QUALITY_HIGH, QUALITY_LOW, QUALITY_VERY_HIGH } from 'mediabunny'
import { expect, test } from 'vitest'
import { CODECS, autoRate, even, isCodec, sizeFor } from '@/editor/export/fileOptions'

test('the size that is shown follows the same sum as the encoder', () => {
  const real = { small: QUALITY_LOW, good: QUALITY_HIGH, best: QUALITY_VERY_HIGH } as unknown as Record<'small' | 'good' | 'best', { _toVideoBitrate: (c: string, w: number, h: number) => number }>
  for (const q of ['small', 'good', 'best'] as const) for (const c of [...CODECS.mp4, ...CODECS.webm]) for (const [w, h] of [[854, 480], [1920, 1080], [2160, 3840]]) expect(Math.abs(autoRate(c, w, h, q) - real[q]._toVideoBitrate(c, w, h)), `${q} ${c} ${w}`).toBeLessThanOrEqual(1000)
  expect(sizeFor(8_000_000, 160_000, 60)).toBe(61_200_000)
})

test('sides are even, and only known codecs are accepted', () => {
  expect([853.3, 480, 1, 607.5].map(even)).toEqual([854, 480, 2, 608])
  expect([isCodec('avc'), isCodec('divx'), isCodec(3)]).toEqual([true, false, false])
})
