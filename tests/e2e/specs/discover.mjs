import { BASE, check, equal, exportAs, newDesign, objects, panel, pixels, ready, saved, state, until } from '../helpers.mjs'

/* The Elements library and its search. The outside libraries are played by stand-ins, so the result does not depend on them. */

const svg = (n, body = '<path d="M4 4h16v16H4z" fill="#0a7f5a"/><path d="M8 8h8v8H8z" fill="#ffd23f"/>') => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${body}<path d="M${n % 20} 1h1v1h-1z" fill="#${(0x112233 + n).toString(16)}"/></svg>`
const KNOWN = ['train', 'nature', 'star', 'car', 'object', 'face']
const PER = 30, MANY = 95
/** How long the server takes to suggest words, in milliseconds. */
let late = 0

export async function standIns(page, many = MANY) {
  const asked = [], down = { commons: false }
  const jpg = await page.evaluate(async () => { const c = new OffscreenCanvas(660, 440), x = c.getContext('2d'); x.fillStyle = '#c81e3a'; x.fillRect(0, 0, 660, 440); x.fillStyle = '#ffffff'; x.fillRect(300, 0, 60, 440); const b = await c.convertToBlob({ type: 'image/jpeg' }); return [...new Uint8Array(await b.arrayBuffer())] })
  await page.route('**/api/workspace/library/search/icons?**', (route) => {
    const p = new URL(route.request().url()).searchParams, q = p.get('q'), n = Number(p.get('page')), total = KNOWN.includes(q) ? many : 0
    asked.push(`icons ${p.get('set')} ${q} ${n}`)
    const items = Array.from({ length: Math.max(0, Math.min(PER, total - (n - 1) * PER)) }, (_, i) => { const k = (n - 1) * PER + i; return { id: `${p.get('set')}:${q}-${k}`, name: `${q} ${p.get('set')} ${k + 1}`, set: 'Stand-in', colorful: true, author: 'Ada Maker', authorUrl: 'https://example.org/ada', licence: { name: 'CC BY 4.0', url: 'https://example.org/by', credit: true }, page: 'https://example.org/set', width: 24, height: 24, svg: svg(k) } })
    return route.fulfill({ json: { total, more: n * PER < total, items } })
  })
  await page.route('**/api/workspace/library/words?**', async (route) => { await new Promise((ok) => setTimeout(ok, late)); await route.fulfill({ json: { words: ['trainer'] } }).catch(() => {}) })
  await page.route('**/api/workspace/library/popular', (route) => route.fulfill({ json: { words: [] } }))
  await page.route('https://commons.wikimedia.org/**', (route) => {
    const p = new URL(route.request().url()).searchParams, q = p.get('gsrsearch'), from = Number(p.get('gsroffset')), kind = /filetype:(\w+)/.exec(q)[1], total = q.startsWith('train ') || q.startsWith('mountain') ? 70 : 0
    asked.push(`commons ${q}`)
    if (down.commons) return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: 'no' })
    const pages = Array.from({ length: Math.max(0, Math.min(PER, total - from)) }, (_, i) => {
      const k = from + i, title = `File:Train ${kind} ${k + 1}`
      const meta = { LicenseShortName: { value: k % 2 ? 'CC BY 4.0' : 'CC0' }, Artist: { value: '<b>Ben Camera</b>' }, LicenseUrl: { value: 'https://example.org/l' } }
      return { index: k + 1, title: `${title}.${kind === 'audio' ? 'mp3' : kind === 'video' ? 'webm' : 'jpg'}`, videoinfo: [{ url: `https://upload.wikimedia.org/${kind}-${k}.${kind === 'audio' ? 'mp3' : 'jpg'}`, width: 660, height: k % 3 ? 440 : 900, size: 1000, duration: kind === 'bitmap' ? undefined : 12, mime: kind === 'audio' ? 'audio/mpeg' : kind === 'video' ? 'video/webm' : 'image/jpeg', thumburl: `https://upload.wikimedia.org/330px-${kind}-${k}.jpg`, descriptionurl: 'https://commons.wikimedia.org/wiki/x', derivatives: kind === 'video' ? [{ src: `https://upload.wikimedia.org/v-${k}.webm`, type: 'video/webm', width: 640, height: 360 }] : [], extmetadata: meta }] }
    })
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { ...(from + PER < total ? { continue: { gsroffset: from + PER } } : {}), query: { searchinfo: { totalhits: total }, pages } } })
  })
  await page.route('https://upload.wikimedia.org/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/jpeg', body: Buffer.from(jpg) }))
  return { asked, down }
}
export const field = (page) => page.getByRole('combobox', { name: 'Search elements' })
const options = (page) => page.getByRole('option').allInnerTexts().then((l) => l.map((t) => t.split('\n')[0].trim()))
export const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) })
export const adds = (page) => page.getByRole('tabpanel').getByRole('button', { name: /^Add / })
export const search = async (page, q) => { await field(page).fill(q); await field(page).press('Enter') }
/** Saved things have a place of their own. The suggestions lie over it while the field is in use. */
const favourite = async (page) => {
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'Saved' }).click()
  await page.getByRole('region', { name: 'Favourites' }).getByRole('button', { name: 'Add train graphic 2', exact: true }).waitFor()
  await page.getByRole('radio', { name: 'Browse' }).click()
}
const count = (page, n, what) => until(async () => (await objects(page)).length === n, what)

export default async function ({ page, errors }, step) {
  let lib
  await step('the library opens with every category', async () => {
    await page.goto(BASE)
    lib = await standIns(page)
    await newDesign(page, 'Social media post')
    await panel(page, 'Elements')
    for (const c of ['Graphics', 'Photos', 'Icons', 'Shapes', 'Stickers', 'Frames and grids', 'Videos', 'Audio', 'Backgrounds', 'Charts', 'Diagrams', 'Mockups']) await page.getByRole('region', { name: c, exact: true }).waitFor()
    const shapes = page.getByRole('region', { name: 'Shapes', exact: true }), head = shapes.getByRole('button', { name: 'Shapes', exact: true })
    await head.click()
    equal(await head.getAttribute('aria-expanded'), 'false', 'closed')
    equal(await shapes.getByRole('button', { name: /^Add / }).count(), 0, 'nothing shown when closed')
    await head.click()
    await shapes.getByRole('button', { name: 'Add Circle', exact: true }).waitFor()
  })
  await step('every topic of what CANVIO brings itself has something in it', async () => {
    const empty = await page.evaluate(async () => {
      const [{ CATEGORIES }, { local }] = await Promise.all([window.__mod('/src/features/discover/categories.ts'), window.__mod('/src/features/discover/providers/local.ts')])
      const own = local.types(), out = []
      for (const c of CATEGORIES) for (const t of c.topics) { const type = t.type ?? c.type; if (!t.group || !own.includes(type) || ['music', 'voice', 'texture'].includes(t.group)) continue; const r = await local.search({ q: ['object', 'face'].includes(t.q) ? '' : t.q ?? '', type, group: t.group, filters: {} }, 1); if (!r.items.length && !t.q) out.push(`${c.id}/${t.id}`) }
      return out
    })
    equal(empty, [], 'topics without anything')
  })
  await step('a long list goes on while scrolling, without repeats', async () => {
    await page.getByRole('button', { name: 'See all photos' }).click()
    const list = page.getByRole('region', { name: /^Photos:/ }).getByRole('button', { name: /^Add / })
    await until(async () => (await list.count()) >= 30, 'first photos')
    check((await list.count()) < 70, 'not everything at once')
    // Only what is near the screen is on the page, so the names are gathered on the way down.
    const seen = new Set(), look = async () => { const l = await list.evaluateAll((x) => x.map((b) => b.getAttribute('aria-label'))); equal(new Set(l).size, l.length, 'no repeats'); for (const n of l) seen.add(n) }
    await until(async () => { await look(); await page.evaluate(() => { const s = document.querySelector('section [data-scroll]'); s.scrollBy({ top: 500 }) }); return (await page.getByText('That is everything').count()) > 0 }, 'the end of the list', 30000)
    await look(); equal(seen.size, 70, 'every photo once')
    await page.getByRole('button', { name: 'Back to all categories' }).click()
  })
  await step('typing gives suggestions that follow what is typed', async () => {
    await field(page).click()
    await page.getByRole('group', { name: 'Ideas' }).waitFor()
    await field(page).pressSequentially('trai')
    await until(async () => (await options(page)).includes('train'), 'train for "trai"')
    await field(page).pressSequentially('n')
    const list = await until(async () => { const o = await options(page); return o.includes('train station') && o }, 'station for "train"')
    for (const w of ['training', 'railway', 'train icon', 'train illustration', 'train track']) check(list.includes(w), `${w} in ${list}`)
    await field(page).fill('coffe')
    const other = await until(async () => { const o = await options(page); return o.some((x) => /coffee/.test(x)) && o }, 'coffee')
    check(!other.some((w) => /train/.test(w)), 'other words, other suggestions')
  })
  await step('arrow keys, Enter and Escape work in the list', async () => {
    late = 1500
    await field(page).fill('train')
    await until(async () => (await options(page)).length > 4, 'list')
    const list = await options(page), answer = page.waitForResponse('**/library/words?**')
    await field(page).press('ArrowDown'); await field(page).press('ArrowDown')
    equal(await field(page).inputValue(), list[1], 'second one is taken over')
    await answer; await page.waitForTimeout(300); late = 0
    equal(await field(page).inputValue(), list[1], 'words that arrive late do not change the choice')
    equal(await page.getByRole('option', { selected: true }).count(), 1, 'one is marked')
    await field(page).press('ArrowUp')
    equal(await field(page).inputValue(), list[0], 'back up')
    await field(page).press('Escape')
    equal(await page.getByRole('listbox').count(), 0, 'closed')
    equal(await field(page).inputValue(), 'train', 'what was typed is back')
    await field(page).press('Enter')
    await tab(page, 'Graphics').waitFor()
    equal((await objects(page)).length, 0, 'no key reached the page')
  })
  await step('results come by kind, with counts', async () => {
    for (const [name, n] of [['Graphics', '95'], ['Photos', '70'], ['Icons', '\\d+'], ['Videos', '70'], ['Audio', '70']]) await page.getByRole('tab', { name: new RegExp(`^${name}\\s*${n}$`) }).waitFor()
    await tab(page, 'Audio').click()
    await until(async () => (await adds(page).count()) >= 30, 'sounds')
    await page.getByRole('button', { name: 'Play Train audio 1', exact: true }).waitFor()
    await tab(page, 'Videos').click()
    await page.getByRole('button', { name: 'Add Train video 1', exact: true }).waitFor()
  })
  await step('filters change what is found', async () => {
    await tab(page, 'Photos').click()
    await page.getByRole('button', { name: 'Add Train bitmap 2', exact: true }).waitFor()
    const before = await adds(page).count()
    await page.getByRole('button', { name: 'Filters' }).click()
    const box = page.getByRole('group', { name: 'Search filters' })
    await box.getByRole('button', { name: 'No credit needed' }).click()
    await until(async () => (await adds(page).count()) > 0 && !(await page.getByRole('button', { name: 'Add Train bitmap 2', exact: true }).count()), 'only free ones')
    await box.getByRole('button', { name: 'Tall' }).click()
    await until(async () => { const l = await adds(page).evaluateAll((x) => x.map((b) => Number(b.getAttribute('aria-label').match(/\d+$/)[0]) - 1)); return l.length > 0 && l.length < before && l.every((k) => k % 2 === 0 && k % 3 === 0) }, 'only tall and free ones')
    check(lib.asked.some((a) => a.includes('haslicense:unrestricted ') || a.endsWith('haslicense:unrestricted')), 'the library was asked for free ones')
    check(!lib.asked.some((a) => a.includes('fileratio')), 'not for a shape, which it cannot tell')
    await page.getByRole('button', { name: 'Filters, 2 on' }).waitFor()
    await box.getByRole('button', { name: 'red', exact: true }).click()
    await until(async () => (await adds(page).count()) > 0, 'red ones')
    await box.getByRole('button', { name: 'blue', exact: true }).click()
    await page.getByText(/Nothing found for "train" with these filters/).waitFor()
    await box.getByRole('button', { name: 'Clear', exact: true }).click()
    await until(async () => (await adds(page).count()) >= 30, 'everything again')
    await page.keyboard.press('Escape')
  })
  await step('a photo keeps its shape and remembers who made it', async () => {
    await page.getByRole('button', { name: 'Add Train bitmap 2', exact: true }).click()
    await count(page, 1, 'photo on the page')
    const [o] = await objects(page)
    check(Math.abs((o.width * o.scaleX) / (o.height * o.scaleY) - 1.5) < 0.02 || Math.abs(o.width / o.height - 1.5) < 0.02, `shape ${o.width} x ${o.height}`)
    const src = await page.evaluate(() => window.__editor.canvas.getObjects()[0].source)
    equal([src.provider, src.author, src.licence, src.credit], ['commons', 'Ben Camera', 'CC BY 4.0', true], 'source')
    await page.getByRole('button', { name: 'Add Train bitmap 2', exact: true }).click()
    await count(page, 2, 'second copy')
    const files = await page.evaluate(async () => (await window.__mod('/src/stores/library.ts')).useLibrary.getState().assets.filter((a) => a.origin?.provider === 'commons').length)
    equal(files, 1, 'stored once')
    await page.evaluate(() => window.__editor.undo())
    await count(page, 1, 'undo')
  })
  await step('a drawing is dragged in, and its colours can be changed', async () => {
    await tab(page, 'Graphics').click()
    const tile = page.getByRole('button', { name: 'Add train graphic 1', exact: true }), stage = await page.getByTestId('stage').boundingBox()
    await tile.dragTo(page.getByTestId('stage'), { targetPosition: { x: stage.width / 2, y: stage.height / 2 } })
    await count(page, 2, 'drawing')
    const kind = await page.evaluate(() => { const o = window.__editor.canvas.getObjects().at(-1); window.__editor.select([o.id]); return { kind: o.kind, parts: o.getObjects?.().length, source: o.source?.provider } })
    equal([kind.kind, kind.source], ['graphic', 'iconify'], 'what it is')
    check(kind.parts >= 3, `it has parts: ${kind.parts}`)
    await page.evaluate(() => window.__editor.deselect())
  })
  await step('details, favourites and credits', async () => {
    await page.getByRole('button', { name: 'About train graphic 2', exact: true }).click({ force: true })
    const d = page.getByRole('dialog', { name: 'train graphic 2' })
    for (const t of ['Ada Maker', 'CC BY 4.0', 'Name the maker where you publish this']) await d.getByText(t).waitFor()
    await d.getByRole('button', { name: 'Add to favourites' }).click()
    await d.getByRole('button', { name: 'In favourites' }).waitFor()
    await d.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Download' }).first().click()
    await page.getByText('2 items need a credit where you publish').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  })
  await step('recent searches are kept, newest first and once each', async () => {
    for (const q of ['star', 'medical', 'Star']) await search(page, q)
    await page.getByRole('button', { name: 'Clear search' }).click()
    equal(await field(page).inputValue(), '', 'cleared')
    await favourite(page)
    await field(page).click()
    await page.getByRole('group', { name: 'Recent searches' }).waitFor()
    equal((await options(page)).slice(0, 3), ['Star', 'medical', 'train'], 'order')
    await page.getByRole('button', { name: 'Remove medical from recent searches' }).click()
    equal((await options(page)).slice(0, 2), ['Star', 'train'], 'one removed')
  })
  await step('everything is still there after a refresh', async () => {
    await saved(page)
    await page.reload()
    await ready(page)
    equal((await objects(page)).length, 2, 'the design')
    await panel(page, 'Elements')
    await favourite(page)
    await field(page).click()
    equal((await options(page)).slice(0, 2), ['Star', 'train'], 'searches')
    await page.getByRole('option', { name: 'train', exact: true }).click()
    await page.getByRole('tab', { name: /^Graphics\s*95$/ }).waitFor()
    await field(page).fill('')
    await page.getByRole('button', { name: 'Clear all' }).click()
    equal(await page.getByRole('group', { name: 'Recent searches' }).count(), 0, 'history is gone')
    await page.getByRole('group', { name: 'Ideas' }).waitFor()
  })
  await step('typing mistakes are forgiven, nonsense finds nothing', async () => {
    await search(page, 'hexagn')
    await page.getByRole('tabpanel').getByRole('button', { name: 'Add Hexagon', exact: true }).waitFor()
    await search(page, 'qzxwvk')
    await page.getByText('Nothing found for "qzxwvk".').waitFor({ timeout: 20000 })
    equal(await adds(page).count(), 0, 'no fillers')
  })
  await step('a library that is down does not stop the others', async () => {
    const before = errors.length
    lib.down.commons = true
    await search(page, 'car')
    await until(async () => (await adds(page).count()) > 5, 'other results')
    await tab(page, 'Photos').click()
    await page.getByText('Wikimedia Commons cannot be reached right now.').waitFor({ timeout: 20000 })
    lib.down.commons = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.getByText('Nothing found for "car".').waitFor({ timeout: 20000 })
    // The browser itself notes the failure that was asked for here.
    check(errors.slice(before).every((e) => /status of 500/.test(e)), `only the expected failure: ${errors.slice(before)}`)
    errors.splice(before)
  })
  await step('CANVIO brings moving stickers, mockups, diagrams and textures', async () => {
    await page.getByRole('button', { name: 'Clear search' }).click()
    let n = (await objects(page)).length
    for (const [see, name] of [['stickers', null], ['mockups', 'Add Phone'], ['frames and grids', null], ['backgrounds', null], ['charts', null], ['diagrams', null]]) {
      await page.getByRole('button', { name: `See all ${see}` }).click()
      if (see === 'stickers') await page.getByRole('button', { name: 'Animated', exact: true }).click()
      if (see === 'backgrounds') {
        await page.getByRole('region', { name: /: / }).getByRole('button', { name: /^Add / }).first().click()
        await until(async () => { const b = (await state(page)).pages[0].background; return b && !(b.type === 'color' && b.color === '#ffffff') }, 'the page has a background')
        equal((await objects(page)).length, n, 'nothing in front of it')
        await page.getByRole('button', { name: 'Back to all categories' }).click()
        continue
      }
      const b = name ? page.getByRole('button', { name, exact: true }) : page.getByRole('region', { name: /: / }).getByRole('button', { name: /^Add / }).first()
      await b.click()
      n = await until(async () => { const m = (await objects(page)).length; return m > n && m }, `${see} added`)
      if (see === 'stickers') check(await page.evaluate(() => !!window.__editor.canvas.getObjects().at(-1).loop), 'the sticker moves')
      await page.getByRole('button', { name: 'Back to all categories' }).click()
    }
    const f = await exportAs(page, 'PNG')
    const p = await pixels(page, f.data, 'image/png', [[0.5, 0.5]])
    equal([p.width, p.height], [1080, 1080], 'export')
  })
  await step('the panel can be made wider, collapsed and opened again', async () => {
    const side = page.locator('section[aria-label="Elements"]'), edge = page.getByRole('separator', { name: 'Panel width' })
    const was = (await side.boundingBox()).width, e = await edge.boundingBox(), stage = (await page.getByTestId('stage').boundingBox()).width
    await page.mouse.move(e.x + e.width / 2, e.y + 200); await page.mouse.down(); await page.mouse.move(e.x + 104, e.y + 200, { steps: 4 }); await page.mouse.up()
    await until(async () => Math.abs((await side.boundingBox()).width - was - 100) < 8, 'wider')
    await edge.focus(); await page.keyboard.press('ArrowLeft')
    await until(async () => Math.abs((await side.boundingBox()).width - was - 80) < 8, 'arrow key')
    await page.getByRole('button', { name: 'Collapse the panel' }).click()
    await until(async () => (await page.getByTestId('stage').boundingBox()).width > stage + was - 10, 'room for the page')
    await page.getByRole('button', { name: 'Expand the panel' }).click()
    await side.waitFor()
    check((await state(page)).pages.length === 1, 'design untouched')
  })
}
