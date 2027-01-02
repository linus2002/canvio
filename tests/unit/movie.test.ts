import { describe, expect, it } from 'vitest'
import { ExportCancelled, withFallback } from '@/editor/export/movie'

describe('when an encoder gives up', () => {
  const run = async (e: unknown) => { const tried: boolean[] = []; const out = await withFallback(async (software) => { tried.push(software); if (!software) throw e; return 'done' }).catch((x: Error) => x); return { tried, out } }
  it('starts over once without the graphics card', async () => {
    for (const name of ['EncodingError', 'OperationError']) expect(await run(new DOMException('Unexpected frame format.', name))).toEqual({ tried: [false, true], out: 'done' })
  })
  it('does not repeat what would fail again, or what was cancelled', async () => {
    for (const e of [new ExportCancelled(), new Error('A file is missing'), new DOMException('Decoding error.', 'EncodingError')]) expect(await run(e)).toEqual({ tried: [false], out: e })
  })
  it('passes on a second refusal', async () => {
    const e = new DOMException('No', 'EncodingError')
    await expect(withFallback(() => Promise.reject(e))).rejects.toBe(e)
  })
})
