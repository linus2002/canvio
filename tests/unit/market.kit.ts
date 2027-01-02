import { expect } from 'vitest'
import { Person, type Any, type Running } from './workspace.kit'

/* What the marketplace tests share: somebody who offers something, and somebody who approves it. */

let made = 0
export const webp = () => Uint8Array.from([...new TextEncoder().encode('RIFF'), 1, 1, 1, 1, ...new TextEncoder().encode('WEBPVP8 '), ++made % 251, ++made % 241, ...Array(60).fill(3)])
export const png = () => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ++made % 251, ++made % 241, ...Array(300).fill(5)])
export const about = (o: object) => ({ 'x-asset': encodeURIComponent(JSON.stringify(o)) })
export const FACTS = { title: 'Autumn menu', about: 'A two page menu for a small restaurant.', category: 'templates', tags: ['menu', 'autumn', 'food'], licence: 'commercial' }
export const pages = (words = 'Soup of the day') => [{ id: 'page-one-1', name: 'Front', background: { type: 'color', color: '#fff' }, objects: [{ type: 'textbox', id: 'object-one', text: words, left: 1, top: 1 }], notes: 'Secret note', transition: 'none', duration: 5, extra: 'no' }]
export const boss = async (w: Running): Promise<Person> => { const p = await Person.join(w, 'Boss'); w.work.setAdmin(p.me.username, true); return p }
export const ok = (r: { status: number; body: Any }): Any => { expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body }
export const pic = async (p: Person, id: string): Promise<string> => ok(await p.ask('PUT', `/market/items/${id}/pics?w=800&h=600`, webp(), { 'content-type': 'image/webp' })).id
export async function offer(p: Person, more: object = {}, project: object = {}): Promise<string> {
  const { id } = ok(await p.post('/market/items', { kind: 'template', category: 'templates' }))
  const file = ok(await p.ask('PUT', `/market/items/${id}/files/asset-number-1`, png(), about({ name: 'plate.png', mime: 'image/png', type: 'image', width: 10, height: 10 })))
  ok(await p.patch(`/market/items/${id}/draft`, { ...FACTS, ...more, files: [file.id], pics: [await pic(p, id)], project: { id: 'not-online-1', kind: 'design', categoryId: 'menu', width: 800, height: 600, content: { pages: pages() }, ...project } }))
  return id
}
export const send = (p: Person, id: string) => p.post(`/market/items/${id}/submit`, { agree: true })
export async function approve(b: Person, item: string): Promise<void> { const v = ok(await b.get('/market/manage/queue')).items.find((x: Any) => x.item === item); ok(await b.post(`/market/manage/versions/${v.id}/decide`, { to: 'live' })) }
export async function shelf(w: Running, more: object = {}) { const b = await boss(w), maker = await Person.join(w, 'Maker'), id = await offer(maker, more); ok(await send(maker, id)); await approve(b, id); return { b, maker, id } }
