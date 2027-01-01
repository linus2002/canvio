import { BASE, check, equal, media, ready, saved, startStudio, state, until } from '../helpers.mjs'

/* What ties the studios together: the dashboard, sending things between them, and links. */
export default async function ({ page }, step) {
  const library = () => page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().designs.map(({ id, title, kind, categoryId, createdAt, updatedAt, thumbnail, exportSettings, media, pageCount }) => ({ id, title, kind, categoryId, dates: createdAt > 0 && updatedAt >= createdAt, thumb: thumbnail?.size ?? 0, exportSettings, media, pageCount })))
  const content = (id) => page.evaluate(async (id) => (await window.__mod('/src/stores/library.ts')).loadContent(id), id)

  await step('the dashboard opens all twelve studios without loading their engines', async () => {
    const seen = []
    page.on('request', (r) => seen.push(new URL(r.url()).pathname))
    await page.goto(BASE)
    const cards = page.getByRole('link').filter({ hasNot: page.locator('nav') })
    const hrefs = await until(async () => { const h = await cards.evaluateAll((l) => [...new Set(l.map((a) => a.getAttribute('href')).filter((x) => x?.startsWith('/studio/')))]); return h.length >= 12 && h }, 'twelve studios')
    equal(hrefs.length, 12, 'studios')
    await page.waitForTimeout(1200)
    const engines = seen.filter((p) => /EditorController|features\/video\/(VideoPage|Tracks|render)|DocumentPage|tiptap|mediabunny|docx|pptxgen|jspdf/i.test(p))
    equal([...new Set(engines)], [], 'engines loaded on the dashboard')
    for (const h of hrefs) { await page.goto(BASE + h); await page.getByRole('heading', { level: 1 }).waitFor() }
  })
  let deck
  await step('a drawing goes into a new presentation and stays editable', async () => {
    await startStudio(page, 'social', 'Square').catch(async () => { await page.goto(`${BASE}/studio/animation`); await page.getByRole('button', { name: /^Square/ }).first().click(); await ready(page) })
    await page.keyboard.press('r')
    await until(async () => (await state(page)).selection, 'a square')
    await saved(page)

    await page.getByRole('button', { name: 'File' }).click()
    await page.getByRole('menuitem', { name: 'Send to another project' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Presentation', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    deck = await until(async () => (await library()).find((d) => d.categoryId === 'presentation'), 'a presentation')
    const c = await content(deck.id)
    equal(c.pages.at(-1).objects.map((o) => o.kind), ['shape'], 'the square is still a shape')
    const o = c.pages.at(-1).objects[0]
    check(o.left > 0 && o.left + o.width * o.scaleX < 1920, 'on the slide')
  })
  const send = async (name) => {
    await page.getByRole('button', { name: 'File' }).click()
    await page.getByRole('menuitem', { name: 'Send to another project' }).click()
    await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  }
  await step('and into a document, a video, an animation and a whiteboard', async () => {
    for (const n of ['Document', 'Video', 'Animation', 'Whiteboard']) await send(n)
    const all = await library()
    for (const kind of ['document', 'video', 'animation', 'whiteboard']) check(all.some((d) => d.kind === kind), `${kind} was made`)
    const doc = await content(all.find((d) => d.kind === 'document').id), video = await content(all.find((d) => d.kind === 'video').id)
    check(/"type":"picture"/.test(JSON.stringify(doc.document)), 'picture in the document')
    check(video.video.clips.length + (video.video.overlays?.length ?? 0) >= 1, 'picture in the video')
  })
  await step('every project keeps the same facts', async () => {
    for (const d of await library()) {
      check(d.id && d.title && d.kind && d.dates, `${d.kind}: id, name, kind and dates`)
      check(d.thumb > 0, `${d.kind}: thumbnail`)
      check(Array.isArray(d.media), `${d.kind}: media list`)
    }
  })
  await step('each one opens in its own studio', async () => {
    const paths = { document: '/document/', video: '/video/', animation: '/animation/', whiteboard: '/whiteboard/' }
    for (const d of await library()) {
      await page.goto(`${BASE}/projects`)
      // By address, because projects made from one another can share a name.
      await page.locator(`main a[href$="${d.id}"]`).first().click()
      await page.waitForURL((u) => u.pathname === `${paths[d.kind] ?? '/design/'}${d.id}`)
    }
  })
  await step('view links show documents and whiteboards', async () => {
    const tokens = await page.evaluate(async () => {
      const { useLibrary, patchDesign } = await window.__mod('/src/stores/library.ts'), out = {}
      for (const d of useLibrary.getState().designs.filter((x) => ['document', 'whiteboard'].includes(x.kind))) { out[d.kind] = `t-${d.kind}`; await patchDesign(d.id, { shares: [{ token: out[d.kind], access: 'view', createdAt: 1 }] }) }
      return out
    })
    await page.goto(`${BASE}/s/${tokens.whiteboard}`)
    const img = page.getByRole('img', { name: /page 1/ })
    await img.waitFor()
    check(await img.evaluate((i) => i.naturalWidth > 100), 'the board is drawn')
    await page.goto(`${BASE}/s/${tokens.document}`)
    await page.getByRole('document').waitFor()
    await page.getByRole('document').locator('img').first().waitFor()
  })
  await step('photos open in the photo studio', async () => {
    const f = await media(page)
    await page.goto(`${BASE}/studio/photo`)
    const pick = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: /photo|file|import/i }).first().click()
    await (await pick).setFiles(f['photo.png'])
    await ready(page)
    const s = await state(page)
    equal([s.width, s.height], [640, 400], 'the size of the photo')
  })
}
