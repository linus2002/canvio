import { afterEach, beforeEach, expect, test } from 'vitest'
// @ts-expect-error plain JavaScript, shared with the server
import { allowed, cloudHandler, sanity } from '../../server/sanity.mjs'
// @ts-expect-error plain JavaScript
import { fakeSanity } from '../fake-sanity.mjs'

let fake: Awaited<ReturnType<typeof fakeSanity>>
beforeEach(async () => { fake = await fakeSanity() })
afterEach(() => fake.close())
const design = (title: string, more = {}) => ({ id: 'd1', title, kind: 'design', media: ['a1'], ...more })

test('records go up, come down in order and keep readable fields', async () => {
  const c = sanity(fake.env)
  const { results } = await c.push([{ collection: 'designs', itemId: 'd1', record: design('Poster') }, { collection: 'assets', itemId: 'a1', record: { id: 'a1', name: 'deck.pptx', type: 'pptx', fileRef: 'f1' } }])
  expect(results.map((r: { result: string }) => r.result)).toEqual(['saved', 'saved'])
  expect(fake.docs.get('canvio.designs.d1')).toMatchObject({ name: 'Poster', kind: 'Project: design', usesFiles: ['a1'] })
  expect(fake.docs.get('canvio.assets.a1')).toMatchObject({ kind: 'PowerPoint' })
  const down = await c.changes()
  expect(down.changes.map((x: { itemId: string }) => x.itemId).sort()).toEqual(['a1', 'd1'])
  expect(down.changes.find((x: { itemId: string }) => x.itemId === 'd1').record).toEqual(design('Poster'))
  expect((await c.changes(down.cursor.after, down.cursor.afterId)).changes).toEqual([])
})

test('an older version never writes over a newer one, and the rest of the batch still goes up', async () => {
  const c = sanity(fake.env)
  const first = (await c.push([{ collection: 'designs', itemId: 'd1', record: design('One') }])).results[0]
  expect((await c.push([{ collection: 'designs', itemId: 'd1', record: design('Two'), rev: first.rev }])).results[0].result).toBe('saved')
  const { results } = await c.push([{ collection: 'designs', itemId: 'd1', record: design('Old'), rev: first.rev }, { collection: 'folders', itemId: 'x', record: { id: 'x', name: 'Folder' } }])
  expect(results.map((r: { result: string }) => r.result)).toEqual(['conflict', 'saved'])
  expect(fake.docs.get('canvio.designs.d1').name).toBe('Two')
})

test('long content is packed, and what cannot fit is reported instead of lost', async () => {
  const c = sanity(fake.env), pages = Array.from({ length: 40_000 }, (_, i) => ({ id: i, text: 'the same words again' }))
  expect((await c.push([{ collection: 'contents', itemId: 'd1', record: { id: 'd1', pages } }])).results[0].result).toBe('saved')
  expect((await c.changes()).changes[0].record.pages).toHaveLength(40_000)
  const noise = Array.from({ length: 700_000 }, () => Math.random().toString(36).slice(2, 12)).join('')
  expect((await c.push([{ collection: 'contents', itemId: 'd2', record: { id: 'd2', noise } }])).results[0].result).toBe('too-large')
  // The stand-in reads the whole library for every query, which takes a while with content this long.
}, 60_000)

test('files come back byte for byte, and shared parts stay until the last file goes', async () => {
  const c = sanity(fake.env), a = Buffer.from('first part '), b = Buffer.from('second part')
  for (const ref of ['f1', 'f2']) {
    const parts = [await c.putPart(ref, 0, a), await c.putPart(ref, 1, b)]
    await c.commitFile({ ref, name: 'x.bin', mime: 'video/mp4', size: a.length + b.length, parts })
  }
  const read = async (ref: string) => { const out = []; for await (const x of (await c.openFile(ref)).read()) out.push(x); return Buffer.concat(out).toString() }
  expect(await read('f1')).toBe('first part second part')
  expect((await c.haveFiles(['f1', 'nope'])).refs).toEqual(['f1'])
  const up = (await c.push([{ collection: 'assets', itemId: 'a1', record: { id: 'a1', type: 'video', fileRef: 'f1' } }, { collection: 'assets', itemId: 'a2', record: { id: 'a2', type: 'video', fileRef: 'f2' } }])).results
  await c.push([{ collection: 'assets', itemId: 'a1', gone: true, rev: up[0].rev }])
  expect((await c.haveFiles(['f1', 'f2'])).refs).toEqual(['f2'])
  expect(await read('f2')).toBe('first part second part')
  await c.push([{ collection: 'assets', itemId: 'a2', gone: true, rev: up[1].rev }])
  expect(fake.blobs.size).toBe(0)
})

test('problems are explained', async () => {
  expect(await sanity({}).status()).toEqual({ configured: false })
  expect(await sanity({ ...fake.env, SANITY_TOKEN: 'wrong-token-000' }).status()).toMatchObject({ ok: false, code: 'token' })
  expect(await sanity({ ...fake.env, SANITY_DATASET: 'other' }).status()).toMatchObject({ ok: false, code: 'missing' })
  fake.failWith((_m: string, p: string) => (p.includes('mutate') ? 403 : 0))
  expect(await sanity(fake.env).status()).toMatchObject({ ok: false, code: 'permission' })
  fake.failWith(null)
  const good = await sanity(fake.env).status()
  expect(good).toMatchObject({ ok: true, records: 0, files: 0 })
  expect(JSON.stringify(good)).not.toContain(fake.env.SANITY_TOKEN)
  expect(fake.docs.size).toBe(0)
})

test('only this app on this computer gets in', async () => {
  const req = (over = {}, headers = {}) => ({ socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost:5174', 'x-canvio': '1', ...headers }, ...over })
  expect(allowed(req())).toBe(true)
  expect(allowed(req({}, { origin: 'http://localhost:5174' }))).toBe(true)
  expect(allowed(req({}, { origin: 'https://evil.example' }))).toBe(false)
  expect(allowed(req({}, { host: 'evil.example' }))).toBe(false)
  expect(allowed(req({}, { 'x-canvio': undefined }))).toBe(false)
  expect(allowed(req({ socket: { remoteAddress: '192.168.1.20' } }))).toBe(false)
  await expect(sanity(fake.env).push([{ collection: 'settings', itemId: 'x', record: {} }])).rejects.toThrow('Unknown record')
  expect(typeof cloudHandler(() => fake.env)).toBe('function')
})
