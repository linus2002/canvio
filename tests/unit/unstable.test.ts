import { afterAll, beforeAll, expect, it } from 'vitest'
import { box, page, Person, run, sleep, until, type Live, type Running } from './workspace.kit'

/* Three people edit one design while their connections keep breaking, sometimes in the middle of a change. */
let at: Running
beforeAll(async () => { at = await run({ options: { signUpsPerHour: 1000 } }) })
afterAll(() => at.stop())

it('nothing is lost and everyone ends up with the same design', async () => {
  const people = await Promise.all(['Ivy', 'Jon', 'Kay'].map((n) => Person.join(at, n))), [owner] = people
  const id = await owner.project({ content: { pages: [page('page0001', [box('base0001'), box('base0002')])] } })
  for (const p of people.slice(1)) await owner.put(`/projects/${id}/people/${p.me.id}`, { level: 'edit' })
  let seed = 7
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const made: string[] = []
  const work = async (p: Person, n: number) => {
    let live: Live = p.live(id)
    await live.ready()
    for (let i = 0; i < 25; i++) {
      const name = `add${n}${String(i).padStart(4, '0')}`
      live.edit((l) => l.map((x) => ({ ...x, objects: [...x.objects, box(name, { left: i, top: n })] })))
      made.push(name)
      if (chance() < 0.3) live.move('base0001', { [['left', 'top', 'angle'][n]]: i })
      await sleep(chance() * 12)
      // The line goes dead, work goes on without it, and then it comes back.
      if (chance() < 0.3) { live.ws.terminate(); live.move('base0002', { [['left', 'top', 'angle'][n]]: i }); await sleep(chance() * 60); live = p.live(id, { doc: live.doc }); if (chance() < 0.6) await live.ready() }
    }
    live.ws.terminate()
    live = p.live(id, { doc: live.doc })
    await live.ready()
    return live
  }
  const ends = await Promise.all(people.map(work)), shape = (l: Live) => JSON.stringify(l.pages())
  await until(() => new Set(ends.map(shape)).size === 1 && ends[0].pages()[0].objects.length === 2 + made.length, 'the same design everywhere', 8000)
  const ids = ends[0].pages()[0].objects.map((o) => o.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect([...ids].sort()).toEqual(['base0001', 'base0002', ...made].sort())
  for (const l of ends) l.leave()
  await until(() => at.work.live.counts().rooms === 0 || Object.values(at.work.live.counts()).every((n) => n <= 3), 'closed connections are forgotten')
  // What is on disk is what they saw.
  const kept = (await owner.get(`/projects/${id}/content`)).body.content.pages
  expect(kept[0].objects.map((o: { id: string }) => o.id).sort()).toEqual([...ids].sort())
}, 40_000)
