import { BASE, check, equal, newDesign, objects, panel, ready, saved, until } from '../helpers.mjs'
import { person } from '../people.mjs'

/* Things that go wrong on a real computer: a save that fails, two tabs on one project, a connection that drops. */

const make = (page, kind, extra) => page.evaluate(async ([kind, extra]) => (await (await window.__mod('/src/stores/library.ts')).createDesign({ title: 'Two tabs', categoryId: kind === 'video' ? 'tiktok-video' : 'writer', width: 1080, height: 1920, kind, ...extra })).id, [kind, extra])
const words = (page) => page.locator('.doc.ProseMirror').innerText()
const titles = (page) => page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().designs.map((d) => d.title))

export default async function ({ ctx, page, errors, watch }, step) {
  await step('a save that fails is announced, kept aside, and tried again', async () => {
    await newDesign(page, 'Social media post'); await saved(page)
    await page.evaluate(async () => { const { storage } = await window.__mod('/src/services/storage.ts'); window.__put = storage.putMany.bind(storage); storage.putMany = async () => { throw new DOMException('full', 'QuotaExceededError') } })
    await panel(page, 'Elements')
    await page.getByRole('button', { name: 'Add Star', exact: true }).first().click()
    await page.locator('[data-status="error"]').waitFor()
    await page.locator('.shadow-pop', { hasText: 'Try now' }).waitFor()
    const { held, draft } = await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return { held: e.defaultPrevented, draft: JSON.parse(localStorage.getItem(`canvio-draft-${location.pathname.split('/').pop()}`)).pages[0].objects.length } })
    check(held, 'the tab warns before it closes'); equal(draft, 1, 'the change is kept aside')
    await page.evaluate(async () => { const { storage } = await window.__mod('/src/services/storage.ts'); storage.putMany = window.__put })
    await saved(page)
    check(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return !e.defaultPrevented }), 'the warning is gone')
    await page.reload(); await ready(page)
    equal((await objects(page)).length, 1, 'the star is stored')
  })
  await step('work done while a page is being drawn again stays', async () => {
    await newDesign(page, 'Poster')
    const done = await page.evaluate(async () => {
      const { insert } = await window.__mod('/src/editor/elements/insert.ts'), { useEditor } = await window.__mod('/src/stores/editor.ts')
      const e = window.__editor, wait = (ms) => new Promise((r) => setTimeout(r, ms)), page = () => { const s = useEditor.getState(); return s.pages.find((p) => p.id === s.pageId).objects }
      for (let i = 0; i < 3; i++) await insert({ type: 'text', preset: 'body' }, { x: 300 + i * 200, y: 300 })
      await wait(500)
      const [stays, moves, goes] = page().map((o) => o.id), left = page()[1].left
      // Keeps the page loading for as long as the new element needs.
      let busy = true
      const adding = insert({ type: 'text', preset: 'heading' }, { x: 500, y: 700 }).then(() => { busy = false })
      while (busy) { e.redraw(); await wait(0) }
      await adding
      e.redraw(); e.select([moves]); e.nudge(40, 0); e.select([goes]); e.remove(); e.redraw()
      await wait(1200)
      const now = page(), shown = e.canvas.getObjects().map((o) => o.id)
      // The same when someone else's change comes in at that moment.
      const others = useEditor.getState().pages.map((p) => ({ ...p, objects: p.objects.map((o) => (o.id === stays ? { ...o, top: 900 } : o)) }))
      busy = true
      const again = insert({ type: 'text', preset: 'subheading' }, { x: 500, y: 1000 }).then(() => { busy = false })
      while (busy) { e.redraw(); await wait(0) }
      e.applyRemote(others, { width: useEditor.getState().width, height: useEditor.getState().height })
      await again; await wait(1200)
      return { count: now.length, moved: Math.round(now.find((o) => o.id === moves).left - left), gone: !now.some((o) => o.id === goes), agree: JSON.stringify(now.map((o) => o.id)) === JSON.stringify(shown), after: page().length, theirs: page().find((o) => o.id === stays).top }
    })
    equal(JSON.stringify(done), JSON.stringify({ count: 3, moved: 40, gone: true, agree: true, after: 4, theirs: 900 }), 'added, moved and deleted')
    await saved(page); await page.reload(); await ready(page)
    equal((await objects(page)).length, 4, 'all of it is stored')
  })
  await step('a document in two tabs follows the other tab, and never loses a version', async () => {
    const id = await make(page, 'document', { document: { content: '<p>Start</p>', settings: await page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).emptyDocument().settings) } })
    const two = await ctx.newPage(); watch(two)
    await Promise.all([page, two].map(async (p) => { await p.goto(`${BASE}/document/${id}`); await p.locator('.doc.ProseMirror').waitFor(); await saved(p) }))
    const type = (p, t) => p.evaluate(async (t) => { const s = await window.__mod('/src/features/documents/store.ts'); s.getEditor().commands.insertContentAt(1, t) }, t)
    await type(page, 'First. '); await saved(page)
    await until(async () => (await words(two)).includes('First.'), 'the other tab shows it')
    // Both change it before either has saved.
    await until(() => two.evaluate(async () => (await window.__mod('/src/features/documents/store.ts')).useDoc.getState().status === 'saved'), 'second tab at rest')
    await Promise.all([type(page, 'Mine. '), type(two, 'Yours. ')])
    await Promise.all([saved(page), saved(two)])
    const all = await until(async () => { const l = await titles(page); return l.some((t) => t === 'Two tabs (from another tab)') && l }, 'both versions are kept')
    equal(all.filter((t) => t.startsWith('Two tabs')).length, 2, 'one copy')
    const kept = await page.evaluate(async () => { const { storage } = await window.__mod('/src/services/storage.ts'); return JSON.stringify((await storage.list('contents')).filter((c) => c.document).map((c) => c.document.content)) })
    check(kept.includes('Mine.') && kept.includes('Yours.'), 'nothing is lost')
    await two.close()
  })
  await step('an error in a panel leaves the design alone', async () => {
    await newDesign(page, 'Poster'); const before = errors.length
    await page.evaluate(async () => { const { useEditor } = await window.__mod('/src/stores/editor.ts'), s = useEditor.getState(); window.__sel = s.selection; useEditor.setState({ inspector: 'position', selection: { get ids() { throw new Error('test: broken panel') }, count: 1 } }) }).catch(() => undefined)
    await page.getByText('stopped working').first().waitFor()
    await page.evaluate(async () => { const { useEditor } = await window.__mod('/src/stores/editor.ts'); useEditor.setState({ inspector: null, selection: window.__sel }) })
    for (const b of await page.getByRole('button', { name: 'Try again' }).all()) await b.click().catch(() => undefined)
    await until(async () => !(await page.getByText('stopped working').count()), 'the parts come back')
    await panel(page, 'Text')
    await page.getByRole('button', { name: 'Add a heading' }).click()
    await until(async () => (await objects(page)).length === 1, 'the editor still works')
    errors.splice(before)
  })
  const ana = await person('Una Reyes')
  try {
    await step('a large file goes on after the connection drops', async () => {
      const r = await ana.page.evaluate(async () => {
        const { sendBytes } = await window.__mod('/src/services/workspace/send.ts'), { api } = await window.__mod('/src/services/workspace/api.ts'), { createDesign } = await window.__mod('/src/stores/library.ts'), { putOnline } = await window.__mod('/src/features/online/projects.ts')
        const d = await createDesign({ title: 'Big', categoryId: 'poster', width: 800, height: 600 }); await putOnline(d.id)
        const b = new Uint8Array(20 * 1024 * 1024); for (let i = 0; i < b.length; i += 997) b[i] = i & 255
        b.set([0x89, 0x50, 0x4e, 0x47])
        const real = window.fetch; let parts = 0, broken = 0, bytes = 0
        window.fetch = async (u, o) => {
          if (String(u).includes('/uploads/') && o.method === 'PUT') {
            parts++
            // The second part gets lost, and so does the answer to its first retry.
            if (parts === 2) { broken++; throw new TypeError('Failed to fetch') }
            bytes += o.body.size
            const r = await real(u, o)
            if (parts === 3) { broken++; throw new TypeError('Failed to fetch') }
            return r
          }
          return real(u, o)
        }
        const about = { 'x-asset': encodeURIComponent(JSON.stringify({ name: 'Big.png', mime: 'image/png', type: 'image' })) }
        const card = await sendBytes(`/projects/${d.id}/assets/reliablefile0001`, new Blob([b], { type: 'image/png' }), about)
        window.fetch = real
        const back = new Uint8Array(await (await real('/api/workspace/assets/reliablefile0001')).arrayBuffer())
        return { size: card.size, broken, extra: bytes - b.length, same: back.length === b.length && back.every((x, i) => x === b[i]), list: (await api('GET', `/projects/${d.id}/assets`)).length }
      })
      equal(r, { size: 20 * 1024 * 1024, broken: 2, extra: 0, same: true, list: 1 }, 'each byte went once')
    })
  } finally { await ana.close() }
}
