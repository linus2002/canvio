import { unzipSync, strFromU8 } from 'fflate'
import { BASE, check, download, equal, media, saved, until, upload } from '../helpers.mjs'

const words = 'The quick survey of the harbour took longer than planned because the boats kept moving with the tide and nobody wanted to repeat a count. '
const text = (page) => page.locator('.doc.ProseMirror')
const pages = async (page) => Number(/of (\d+)/.exec(await page.getByTestId('pages').textContent())[1])
const json = (page) => page.evaluate(async () => (await __mod('/src/features/documents/store.ts')).currentDocument())
const run = (page, code) => page.evaluate(async (c) => { const e = (await __mod('/src/features/documents/store.ts')).getEditor(); return new Function('e', c)(e) }, code)
const stored = (page) => page.evaluate(async () => { const { loadContent, useLibrary } = await __mod('/src/stores/library.ts'); const id = location.pathname.split('/').pop(); return { content: (await loadContent(id)).document, meta: { ...useLibrary.getState().designs.find((d) => d.id === id), thumbnail: undefined, cover: useLibrary.getState().designs.find((d) => d.id === id).thumbnail?.size ?? 0 } } })
const make = async (page, html, settings = {}) => {
  const id = await page.evaluate(async ([html, settings]) => {
    const { createDesign, emptyDocument } = await __mod('/src/stores/library.ts')
    const d = await createDesign({ title: 'Made for a test', categoryId: 'writer', width: 1240, height: 1754, kind: 'document', document: { content: html, settings: { ...emptyDocument().settings, ...settings } } })
    return d.id
  }, [html, settings])
  await page.goto(`${BASE}/document/${id}`)
  await text(page).waitFor()
  await page.waitForTimeout(500)
  return id
}
const save = async (page, format) => {
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await page.getByRole('radio', { name: format }).click()
  return download(page, () => page.getByRole('dialog').getByRole('button', { name: /^Download/ }).click())
}
/** What a PDF reader finds: the text with its place on each page. */
async function readPdf(data) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise
  const out = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i), v = p.getViewport({ scale: 1 })
    const items = (await p.getTextContent()).items
    out.push({ width: v.width, height: v.height, text: items.map((t) => t.str + (t.hasEOL ? ' ' : '')).join('').replace(/\s+/g, ' '), items: items.filter((t) => t.str.trim()).map((t) => ({ s: t.str, x: t.transform[4], y: v.height - t.transform[5] })), links: (await p.getAnnotations()).map((a) => a.url).filter(Boolean), images: (await p.getOperatorList()).fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject).length })
  }
  return { pages: out, outline: await pdf.getOutline(), title: (await pdf.getMetadata()).info.Title }
}
/** The first words on every page, as the editor shows them. */
const firstWords = (page) => page.evaluate(async () => {
  const { readPages } = await __mod('/src/features/documents/ops.ts'), { sheetOf } = await __mod('/src/features/documents/geometry.ts'), { useDoc } = await __mod('/src/features/documents/store.ts')
  const s = useDoc.getState(), sheet = sheetOf(s.settings)
  return readPages(document.querySelector('.doc-frame'), sheet, s.pages).map((ops) => ops.filter((o) => o.type === 'text' && o.y > sheet.top && o.y < sheet.height - sheet.bottom).slice(0, 6).map((o) => ({ s: o.text, x: o.x * 0.75, y: o.y * 0.75 })))
})

export default async ({ page, ctx, watch }, step) => {
  // The dev server gives files that changed while it runs a new address. Tests have to look at the copy the app uses.
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(5000)
    window.__mod = (path) => import(performance.getEntriesByType('resource').map((r) => r.name).filter((n) => new URL(n).pathname === path).at(-1) ?? path)
  })
  await step('start from a size', async () => {
    await page.goto(`${BASE}/studio/document`)
    await page.getByRole('button', { name: /Letter\s*8\.5/ }).first().click()
    await page.waitForURL(/\/document\//)
    await text(page).waitFor()
    const { settings } = await json(page)
    equal([settings.paper, settings.orientation], ['letter', 'portrait'], 'paper from the start screen')
  })

  await step('write and format', async () => {
    await text(page).click()
    await page.keyboard.type('Harbour survey')
    await page.getByRole('button', { name: /^Text style/ }).click()
    await page.getByRole('button', { name: 'Title', exact: true }).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    check(await page.getByRole('button', { name: 'Text style: Body text' }).count(), 'body text follows a title')
    await page.keyboard.type('Plain ')
    await page.keyboard.press('Control+b')
    await page.keyboard.type('strong')
    await page.keyboard.press('Control+b')
    await page.keyboard.type(' and more')
    await page.getByRole('button', { name: /^Alignment/ }).click()
    await page.getByRole('menuitem', { name: 'Centre' }).click()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: /^Alignment/ }).click()
    await page.getByRole('menuitem', { name: 'Left' }).click()
    await page.getByRole('button', { name: 'Bullet list' }).click()
    await page.keyboard.type('One')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Deeper')
    await page.keyboard.press('Tab')
    const { content } = await json(page)
    equal(content.content[0].attrs.variant, 'title', 'title style')
    equal([content.content[1].attrs.textAlign, content.content[1].content[1].marks[0].type], ['center', 'bold'], 'alignment and bold')
    equal(content.content[2].content[0].content[1].type, 'bulletList', 'nested list')
  })

  await step('font, size, colour and link', async () => {
    await run(page, 'const p = e.state.doc.child(0).nodeSize; e.chain().focus().setTextSelection({ from: p + 1, to: p + 6 }).run()')
    await page.getByRole('button', { name: /^Font:/ }).click()
    await page.getByRole('button', { name: /^Lora/ }).click()
    await page.getByLabel('Text size').fill('18')
    await page.getByLabel('Text size').press('Enter')
    await page.getByRole('button', { name: 'Text colour' }).click()
    await page.locator('[data-popover] button[aria-label^="#"], [data-popover] button[title^="#"]').nth(3).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Link', exact: true }).click()
    await page.getByLabel('Web or email address').fill('example.com/survey')
    await page.getByRole('button', { name: 'Add link' }).click()
    const marks = (await json(page)).content.content[1].content[0].marks
    const style = marks.find((m) => m.type === 'textStyle').attrs
    equal([style.fontFamily, style.fontSize], ['Lora', 18], 'font and size')
    check(/^#|^rgb/.test(style.color), 'text colour')
    equal(marks.find((m) => m.type === 'link').attrs.href, 'https://example.com/survey', 'link address')
    await run(page, 'e.commands.setLink({ href: "javascript:alert(1)" })')
    check(!JSON.stringify(await json(page)).includes('javascript:'), 'script links are refused')
  })

  await step('tables', async () => {
    await run(page, 'e.chain().focus("end").run()')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Insert table' }).click()
    await page.getByRole('button', { name: '3 by 2', exact: true }).click()
    await page.keyboard.type('Boat')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Count')
    const table = page.locator('.doc.ProseMirror table')
    const shape = () => table.evaluate((t) => [t.rows.length, Math.max(...[...t.rows].map((r) => r.cells.length)), t.querySelectorAll('th').length])
    equal(await shape(), [2, 3, 3], 'new table')
    const pick = async (menu, item) => { await page.getByRole('toolbar', { name: 'Table' }).getByRole('button', { name: menu }).click(); await page.getByRole('menuitem', { name: item }).click() }
    await pick('Rows', 'Add row below'); await pick('Columns', 'Add column right')
    equal(await shape(), [3, 4, 4], 'row and column added')
    await pick('Rows', 'Delete row'); await pick('Columns', 'Delete column')
    equal((await shape()).slice(0, 2), [2, 3], 'row and column removed')
    const cell = (r, c) => table.locator('tr').nth(r).locator('td,th').nth(c)
    const a = await cell(1, 0).boundingBox(), b = await cell(1, 1).boundingBox()
    await page.mouse.move(a.x + 20, a.y + 12); await page.mouse.down(); await page.mouse.move(b.x + 40, b.y + 12, { steps: 6 }); await page.mouse.up()
    await page.getByRole('button', { name: 'Merge cells' }).click()
    equal(await cell(1, 0).getAttribute('colspan'), '2', 'merged')
    await page.getByRole('button', { name: 'Split cell' }).click()
    equal(await cell(1, 0).getAttribute('colspan') ?? '1', '1', 'split again')
    await page.getByLabel('Table style').selectOption('lines')
    equal(await table.getAttribute('data-look'), 'lines', 'table style')
  })

  const files = await media(page)
  await step('pictures', async () => {
    await run(page, 'e.chain().focus("end").run()')
    await page.getByRole('button', { name: 'Pictures', exact: true }).click()
    await upload(page, [files['photo.png']])
    const img = page.locator('.doc.ProseMirror figure img')
    await img.waitFor()
    await until(() => img.evaluate((i) => i.naturalWidth === 640), 'picture shown')
    // The notice about the upload can cover the corner that is dragged.
    await page.getByRole('button', { name: 'Close uploads' }).click()
    const wide = (await img.boundingBox()).width
    await img.click()
    const grip = page.locator('.doc.ProseMirror figure .grip[data-side=right]')
    const g = await grip.boundingBox()
    await page.mouse.move(g.x + 7, g.y + 7); await page.mouse.down(); await page.mouse.move(g.x - 90, g.y, { steps: 5 }); await page.mouse.up()
    await until(async () => (await img.boundingBox()).width < wide - 100, 'smaller after dragging')
    await page.getByRole('button', { name: 'Picture right' }).click()
    equal(await page.locator('.doc.ProseMirror figure').getAttribute('data-align'), 'right', 'picture alignment')
    await page.getByLabel('Picture width').fill('40')
    await page.getByLabel('Picture width').press('Enter')
    const pic = (await json(page)).content.content.find((n) => n.type === 'picture')
    equal([pic.attrs.width, pic.attrs.align, pic.attrs.ratio], [40, 'right', 1.6], 'picture settings')
  })

  await step('undo and redo', async () => {
    const before = JSON.stringify(await json(page))
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    check(JSON.stringify(await json(page)) !== before, 'undone')
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    equal(JSON.stringify(await json(page)), before, 'redone')
  })

  await step('saved, with a cover and its files', async () => {
    await page.getByLabel('Design name').fill('Harbour report')
    await page.getByLabel('Design name').press('Enter')
    await until(async () => (await stored(page)).meta.title === 'Harbour report', 'title saved')
    await saved(page)
    const { meta, content } = await stored(page)
    equal([meta.width, meta.height, meta.media.length], [1275, 1650, 1], 'size and media')
    check(meta.cover > 500, 'project picture')
    equal(typeof content.content, 'object', 'stored as JSON')
    await page.reload()
    await text(page).waitFor()
    equal(await json(page), content, 'same document after a refresh')
  })

  await step('an edit right before a refresh is kept', async () => {
    await run(page, 'e.chain().focus("start").run()')
    await page.keyboard.type('Draft ')
    await page.reload()
    await text(page).waitFor()
    check((await text(page).textContent()).startsWith('Draft Harbour survey'), 'draft recovered')
    await saved(page)
    check(JSON.stringify((await stored(page)).content).includes('Draft Harbour'), 'and saved')
  })

  await step('typing on while a save runs, then leaving, loses nothing', async () => {
    const draft = await page.evaluate(async () => {
      const s = await __mod('/src/features/documents/store.ts')
      const id = location.pathname.split('/').pop()
      s.getEditor().commands.insertContentAt(1, 'A')
      const older = s.saveNow()
      s.getEditor().commands.insertContentAt(1, 'B')
      // What closing the tab does, with the write it starts taken away as the browser may do.
      const { writeDraft, readDraft } = await __mod('/src/services/draft.ts')
      writeDraft(id, { document: s.currentDocument(), title: s.useDoc.getState().title })
      await older
      return { kept: JSON.stringify(readDraft(id) ?? '').includes('BADraft'), status: s.useDoc.getState().status }
    })
    // On a slow computer the next save may have started already.
    equal([draft.kept, draft.status === 'dirty' || draft.status === 'saving'], [true, true], `the older save leaves the newer draft alone (${draft.status})`)
    await saved(page)
    check(JSON.stringify((await stored(page)).content).includes('BADraft'), 'the newer text is stored')
    equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('canvio-draft')).length), 0, 'draft cleaned up')
    await page.evaluate(async () => (await __mod('/src/features/documents/store.ts')).getEditor().commands.deleteRange({ from: 1, to: 3 }))
    await saved(page)
  })

  await step('page setup', async () => {
    const p = page.getByRole('complementary', { name: 'Page' })
    await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Page' }).click()
    await p.getByLabel('Paper size').selectOption('a5')
    await p.getByRole('radio', { name: 'Sideways' }).click()
    await p.getByRole('button', { name: 'Narrow' }).click()
    const size = await page.locator('[data-sheet="0"]').evaluate((e) => [Math.round(e.offsetWidth), Math.round(e.offsetHeight)])
    equal(size, [794, 559], 'A5 on its side')
    await until(async () => { const { meta } = await stored(page); return meta.width === 1240 && meta.height === 874 }, 'size saved with the project')
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Undo', exact: true }).click()
    equal((await json(page)).settings.paper, 'letter', 'page setup can be undone')
  })

  const long = `<h1>First part</h1>${`<p>${words.repeat(5)}</p>`.repeat(9)}<h2>Kept heading</h2><p style="text-align: justify">${words.repeat(9)}</p><ul>${`<li><p>${words}</p></li>`.repeat(6)}</ul><table data-look="grid"><tbody>${`<tr><td><p>Row</p></td><td><p>${words}</p></td></tr>`.repeat(14)}</tbody></table><div data-page-break></div><h1>Last part</h1><p>The end with <a href="https://example.com/more">a link</a>, <strong>bold</strong>, <em>slanted</em> and <span style="font-family: Pacifico">handwriting</span>.</p>`
  await step('pages', async () => {
    await make(page, long, { header: 'Tide tables', footer: 'Harbour office', numbers: 'right', numberStart: 5, cleanFirst: true })
    await until(async () => (await pages(page)) >= 4, 'several pages')
    const bad = await page.evaluate(async () => {
      const { sheetOf } = await __mod('/src/features/documents/geometry.ts'), { useDoc } = await __mod('/src/features/documents/store.ts')
      const s = sheetOf(useDoc.getState().settings), z = useDoc.getState().zoom, top = document.querySelector('.doc-frame').getBoundingClientRect().top
      const out = [], range = document.createRange(), w = document.createTreeWalker(document.querySelector('.doc.ProseMirror'), NodeFilter.SHOW_TEXT)
      for (let n = w.nextNode(); n; n = w.nextNode()) { range.selectNodeContents(n); for (const r of range.getClientRects()) { const y = (r.top + r.height / 2 - top) / z, at = y % s.stride; if (at < s.top || at > s.height - s.bottom) out.push([n.data.slice(0, 20), Math.round(at)]) } }
      return out
    })
    equal(bad, [], 'no text in a margin or between pages')
    const strips = await page.locator('[data-strips]').evaluate((e) => [...e.querySelectorAll('[data-part]')].map((p) => [...p.children].map((c) => c.textContent)))
    equal(strips.slice(0, 4), [[], [], ['Tide tables'], ['Harbour office', '6']], 'header, footer and numbers')
    const count = await pages(page)
    await run(page, 'e.chain().focus("start").insertPageBreak().run()')
    await until(async () => (await pages(page)) === count + 1, 'one more page after a page break')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await until(async () => (await pages(page)) === count, 'and one less after undo')
  })

  await step('PDF', async () => {
    const shown = await firstWords(page), count = await pages(page)
    const { name, data } = await save(page, 'PDF')
    equal(name, 'Made for a test.pdf', 'file name')
    if (process.env.E2E_SHOTS) await (await import('node:fs/promises')).writeFile(`${process.env.E2E_SHOTS}/out.pdf`, data)
    const pdf = await readPdf(data)
    equal(pdf.pages.length, count, 'as many pages as on screen')
    equal([pdf.pages[0].width, pdf.pages[0].height].map(Math.round), [595, 842], 'A4')
    pdf.pages.forEach((p, i) => {
      const squash = (t) => t.replace(/\s+/g, '')
      check(squash(p.text).includes(squash(shown[i].map((w) => w.s).join(''))), `page ${i + 1} starts with "${shown[i].map((w) => w.s).join(' ')}"`)
      const w = shown[i][0], hit = p.items.filter((t) => t.s.trim().startsWith(w.s) || w.s.startsWith(t.s.trim())).some((t) => Math.abs(t.x - w.x) < 1.5 && Math.abs(t.y - w.y) < 1.5)
      check(hit, `page ${i + 1}: "${w.s}" is where it is on screen`)
    })
    check(pdf.pages.map((p) => p.text).join(' ').includes('nobody wanted to repeat a count.'), 'text can be selected as words')
    check(!pdf.pages[0].text.includes('Tide tables') && pdf.pages[1].text.includes('Tide tables') && /Harbour office\s*6/.test(pdf.pages[1].text), 'header, footer and number')
    const last = pdf.pages.at(-1)
    equal(last.links, ['https://example.com/more'], 'link')
    check(last.text.includes('handwriting') && last.images === 0, 'other fonts stay text')
    equal([pdf.title, pdf.outline.map((o) => o.title)], ['Made for a test', ['First part', 'Last part']], 'title and outline')
    equal((await stored(page)).meta.exportSettings.format, 'pdf', 'choice is remembered')
  })

  await step('Word', async () => {
    const { name, data } = await save(page, 'Word document')
    equal(name, 'Made for a test.docx', 'file name')
    const zip = unzipSync(new Uint8Array(data)), xml = strFromU8(zip['word/document.xml'])
    check(xml.includes('w:val="Heading1"') && xml.includes('First part'), 'heading styles')
    check(xml.includes('<w:pageBreakBefore/>') && xml.includes('<w:tbl>') && xml.includes('<w:numPr>'), 'page break, table and list')
    check(/<w:pgSz w:w="11906" w:h="16838"/.test(xml) && xml.includes('<w:titlePg/>') && /<w:pgNumType w:start="5"/.test(xml), 'page setup')
    check(xml.includes('Pacifico') && xml.includes('<w:b/>') && xml.includes('<w:i/>') && xml.includes('w:val="both"'), 'text formatting')
    const parts = Object.keys(zip).filter((k) => /word\/(header|footer)\d/.test(k)).map((k) => strFromU8(zip[k])).join('')
    check(parts.includes('Tide tables') && parts.includes('Harbour office') && parts.includes('PAGE'), 'header, footer and number')
    check(strFromU8(zip['word/_rels/document.xml.rels']).includes('https://example.com/more'), 'link')
  })

  await step('web page, and back again', async () => {
    await make(page, `<h1>Tides &amp; boats</h1><p>High water</p><table data-look="lines"><tbody><tr><th><p>Day</p></th></tr></tbody></table>`, { header: 'A "quoted" header' })
    await page.getByRole('button', { name: 'Pictures', exact: true }).click()
    await page.getByRole('button', { name: 'Add photo.png' }).click()
    await page.locator('.doc.ProseMirror figure img').waitFor()
    const { data } = await save(page, 'Web page')
    const html = data.toString('utf8')
    check(html.includes('data:image/png;base64') && html.includes('@font-face') && !/(src|href)="(blob|http)/.test(html), 'pictures and fonts inside, nothing from elsewhere')
    const other = await ctx.newPage()
    watch(other)
    await other.setContent(html)
    equal(await other.locator('h1').textContent(), 'Tides & boats', 'opens on its own')
    check(await other.locator('img').evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), 'picture shows')
    await other.close()
    await page.goto(`${BASE}/studio/document`)
    await page.getByTestId('studio-import').setInputFiles([{ name: 'tides.html', mimeType: 'text/html', buffer: data }])
    await page.waitForURL(/\/document\//)
    await text(page).waitFor()
    const { content } = await json(page)
    equal(content.content.map((n) => n.type).slice(0, 4), ['heading', 'picture', 'paragraph', 'table'], 'comes back as the same blocks')
  })

  await step('import text, Markdown and unsafe pages', async () => {
    const open = async (file) => { await page.goto(`${BASE}/studio/document`); await page.getByTestId('studio-import').setInputFiles([file]); await page.waitForURL(/\/document\//); await text(page).waitFor(); return (await json(page)).content.content }
    const md = await open({ name: 'plan.md', mimeType: 'text/markdown', buffer: Buffer.from('# Plan\n\nSome **bold** text.\n\n1. One\n2. Two\n   - Inside\n\n| A | B |\n|---|--:|\n| 1 | 2 |\n') })
    equal(md.map((n) => n.type).slice(0, 4), ['heading', 'paragraph', 'orderedList', 'table'], 'Markdown blocks')
    const txt = await open({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('First\nline\n\nSecond <b>') })
    equal(txt.length, 2, 'text paragraphs')
    const html = await open({ name: 'odd.html', mimeType: 'text/html', buffer: Buffer.from('<h2 onclick="window.bad=1">Hi</h2><img src="x" onerror="window.bad=1"><script>window.bad=1</script><p><a href="javascript:window.bad=1">link</a></p>') })
    equal(html.map((n) => n.type).slice(0, 2), ['heading', 'paragraph'], 'only the content')
    check(!JSON.stringify(html).includes('javascript') && !(await page.evaluate(() => window.bad)), 'nothing ran')
  })

  await step('designs, brand and copies', async () => {
    await page.evaluate(async () => { const { createDesign, blankPage } = await __mod('/src/stores/library.ts'); await createDesign({ title: 'Poster', categoryId: 'poster', width: 400, height: 600, pages: [{ ...blankPage(), background: { type: 'color', color: '#ff0000' } }] }) })
    await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Designs' }).click()
    await page.getByRole('button', { name: /^Poster/ }).click()
    await page.getByRole('button', { name: 'Page 1', exact: true }).click()
    await page.locator('.doc.ProseMirror figure img').waitFor()
    await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Brand' }).click()
    const kit = await page.evaluate(async () => { const { createBrandKit, patchBrandKit, setActiveBrandKit } = await __mod('/src/stores/library.ts'); const k = await createBrandKit('Sea'); await patchBrandKit(k.id, { roles: { primary: ['#123456'], secondary: [], accent: [], background: [], text: [] }, fonts: { heading: 'Oswald', subheading: 'Lora', body: 'Nunito' } }); setActiveBrandKit(k.id); return k.id })
    check(kit, 'brand kit')
    await page.getByRole('button', { name: 'Use in the whole document' }).click()
    check(/Oswald/.test(JSON.stringify(await json(page))), 'brand fonts used')
    const from = page.url()
    await page.getByRole('button', { name: 'File menu' }).click()
    await page.getByRole('menuitem', { name: 'Make a copy' }).click()
    await page.waitForURL((u) => String(u) !== from)
    await text(page).waitFor()
    check((await page.getByLabel('Design name').inputValue()).endsWith('copy'), 'copy is open')
    const id = page.url().split('/').pop()
    await page.goto(`${BASE}/design/${id}`)
    await page.waitForURL(/\/document\//)
  })

  await step('pictures sent from elsewhere, and the read-only view', async () => {
    const id = page.url().split('/').pop()
    await page.goto(`${BASE}/projects`)
    const out = await page.evaluate(async (id) => {
      const { appendImagesToDocument } = await __mod('/src/features/documents/bridge.ts'), { useLibrary, loadContent } = await __mod('/src/stores/library.ts')
      const a = useLibrary.getState().assets.find((x) => x.name === 'photo.png')
      await appendImagesToDocument(id, [a])
      return { last: (await loadContent(id)).document.content.content.at(-2), id: a.id, media: useLibrary.getState().designs.find((d) => d.id === id).media.includes(a.id) }
    }, id)
    equal([out.last.type, out.last.attrs.assetId, out.media], ['picture', out.id, true], 'picture added at the end')
    const seen = await page.evaluate(async (id) => {
      const { renderDocument } = await __mod('/src/features/documents/render.ts'), { loadContent } = await __mod('/src/stores/library.ts')
      const host = document.body.appendChild(document.createElement('div'))
      const r = await renderDocument((await loadContent(id)).document, host)
      const n = [r.pages, host.querySelectorAll('img').length, [...host.querySelectorAll('img')].every((i) => i.naturalWidth > 0)]
      host.remove()
      return n
    }, id)
    check(seen[0] >= 1 && seen[1] >= 2 && seen[2], 'laid out without the editor')
  })

  await step('phone', async () => {
    await page.setViewportSize({ width: 390, height: 780 })
    await make(page, long)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    check(over <= 0, 'nothing sticks out')
    const sheet = await page.locator('[data-sheet="0"]').boundingBox()
    check(sheet.x >= 0 && sheet.x + sheet.width <= 390, 'the page fits')
    await page.getByRole('toolbar', { name: 'Formatting' }).evaluate((e) => { e.scrollLeft = e.scrollWidth })
    await page.getByRole('button', { name: 'Clear formatting' }).click()
    await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Page' }).click()
    await page.getByLabel('Paper size').selectOption('legal')
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/phone.png` })
    await saved(page).catch(() => undefined)
  })
}
