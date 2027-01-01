import { BASE, check, equal, exportAs, newDesign, objects, ready, saved, until } from '../helpers.mjs'

/* A library from before the file store existed: bytes inside the records, plain brand kits, database version 1. */
const seed = (page) => page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 200; c.height = 100
  const g = c.getContext('2d'); g.fillStyle = '#c22'; g.fillRect(0, 0, 200, 100)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png')), at = Date.now() - 1e6
  const db = await new Promise((ok, no) => { const q = indexedDB.open('canvio', 1); q.onupgradeneeded = () => { for (const n of ['designs', 'contents', 'assets', 'folders', 'brandKits', 'comments', 'activity', 'settings']) q.result.createObjectStore(n, { keyPath: 'id' }) }; q.onsuccess = () => ok(q.result); q.onerror = no })
  const tx = db.transaction(['designs', 'contents', 'assets', 'brandKits'], 'readwrite')
  tx.objectStore('assets').put({ id: 'old-photo', name: 'red.png', type: 'image', mime: 'image/png', size: blob.size, width: 200, height: 100, createdAt: at, blob })
  tx.objectStore('brandKits').put({ id: 'old-kit', name: 'Old brand', colors: ['#112233', '#ddeeff'], fonts: { heading: 'Poppins', subheading: 'Poppins', body: 'Poppins' }, createdAt: at })
  tx.objectStore('designs').put({ id: 'old-design', title: 'Made earlier', categoryId: 'social-post', kind: 'design', width: 1080, height: 1080, pageCount: 1, folderId: null, starred: false, trashedAt: null, isBrandTemplate: false, origin: 'mine', createdAt: at, updatedAt: at, collaborators: [], shares: [] })
  tx.objectStore('contents').put({ id: 'old-design', pages: [{ id: 'p1', name: '', background: { type: 'color', color: '#ffffff' }, objects: [{ type: 'Image', version: '7.4.0', id: 'o1', kind: 'image', assetId: 'old-photo', src: 'asset:old-photo', left: 540, top: 540, originX: 'center', originY: 'center', width: 200, height: 100, scaleX: 2, scaleY: 2 }] }] })
  await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = no })
  db.close()
})
const lib = (page, pick) => page.evaluate(async (p) => { const s = (await window.__mod('/src/stores/library.ts')).useLibrary.getState(); return JSON.parse(JSON.stringify(s[p])) }, pick)
const red = (page) => page.evaluate(() => { const o = window.__editor.canvas.getObjects().find((x) => x.assetId), c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.drawImage(o.getElement(), 5, 5, 1, 1, 0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) })

export default async function ({ page }, step) {
  await step('a library from the previous version opens', async () => {
    await page.route('**/seed.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }))
    await page.goto(`${BASE}/seed.html`)
    await seed(page)
    await page.goto(`${BASE}/projects`)
    await page.getByText('Made earlier').first().waitFor()
    await page.goto(`${BASE}/design/old-design`)
    await ready(page)
    equal((await objects(page)).length, 1, 'objects')
    equal(await red(page), [204, 34, 34], 'photo colour')
  })
  await step('its files move to the file store, and nothing is lost', async () => {
    await until(async () => (await lib(page, 'assets'))[0]?.fileRef, 'file moved', 30000)
    const r = await page.evaluate(async () => { const { local, files } = await window.__mod('/src/services/storage.ts'); const a = await local.get('assets', 'old-photo'); return { inside: 'blob' in a, size: a.size, stored: (await files.sizes()).get(a.fileRef) } })
    equal([r.inside, r.stored], [false, r.size], 'bytes outside the record, all there')
    await until(async () => (await lib(page, 'designs')).find((d) => d.id === 'old-design').media?.includes('old-photo'), 'the use of the photo is known')
    const kit = (await lib(page, 'brandKits')).find((k) => k.id === 'old-kit')
    check(kit.colors.includes('#112233') && kit.colors.includes('#ddeeff'), 'kit colours stay')
    await page.reload()
    await ready(page)
    equal(await red(page), [204, 34, 34], 'photo colour after moving')
  })
  await step('a download can stay in the library', async () => {
    await exportAs(page, 'PNG', (d) => d.getByText('Keep a copy in the media library').click())
    await until(async () => (await lib(page, 'assets')).length === 2, 'the kept copy')
    const kept = (await lib(page, 'assets')).find((a) => a.id !== 'old-photo')
    equal([kept.source, kept.projectId, kept.width], ['export', 'old-design', 1080], 'where it came from')
    // The same picture again is not stored twice.
    await exportAs(page, 'PNG')
    await page.waitForTimeout(1500)
    equal((await lib(page, 'assets')).length, 2, 'files after the same download')
  })
  await step('your own templates are with the others, and make a new project', async () => {
    await page.evaluate(async () => { const s = await window.__mod('/src/stores/library.ts'); await s.patchDesign('old-design', { isBrandTemplate: true }) })
    await page.goto(`${BASE}/templates`)
    await page.getByRole('heading', { name: 'Your templates' }).waitFor()
    await page.getByRole('button', { name: 'Use Made earlier' }).click()
    await page.waitForURL((u) => u.pathname.startsWith('/design/') && !u.pathname.endsWith('old-design'))
    await ready(page)
    equal((await objects(page)).length, 1, 'objects in the new project')
    equal((await lib(page, 'designs')).filter((d) => d.isBrandTemplate).length, 1, 'the new project is not a template itself')
  })
  await step('new work still saves', async () => {
    await newDesign(page, 'Social media post')
    await saved(page)
    equal((await lib(page, 'designs')).length, 3, 'projects')
  })
}
