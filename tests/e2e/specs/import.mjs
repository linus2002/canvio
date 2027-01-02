import { resolve } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { BASE, check, equal, media, ready, until } from '../helpers.mjs'

/* The Import Center: what is in a file is shown first, and what cannot come across is said. */
const own = (n) => resolve('tests/files', n)
const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const rels = (...l) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.map(([id, type, to]) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${to}"/>`).join('')}</Relationships>`
const words = (t, y, font) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="${y}"/><a:ext cx="6000000" cy="900000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="3200" b="1"><a:latin typeface="${font}"/></a:rPr><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp>`
const slide = (body) => `<p:sld ${A}><p:cSld><p:spTree>${body}</p:spTree></p:cSld></p:sld>`
const deck = () => Buffer.from(zipSync(Object.fromEntries(Object.entries({
  'ppt/presentation.xml': `<p:presentation ${A}><p:sldIdLst><p:sldId id="256" r:id="r1"/><p:sldId id="257" r:id="r2"/><p:sldId id="258" r:id="r3"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
  'ppt/_rels/presentation.xml.rels': rels(['r1', 'slide', 'slides/slide1.xml'], ['r2', 'slide', 'slides/slide2.xml'], ['r3', 'slide', 'slides/slide3.xml']),
  'ppt/slides/slide1.xml': slide(words('First slide', 900000, 'Gotham')), 'ppt/slides/slide2.xml': slide(words('Second slide', 900000, 'Gotham')),
  'ppt/slides/slide3.xml': slide(`${words('Third slide', 900000, 'Gotham')}<p:graphicFrame><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram"/></a:graphic></p:graphicFrame>`),
}).map(([k, v]) => [k, strToU8(v)]))))

export default async function ({ page }, step) {
  const card = (name) => page.getByRole('listitem', { name, exact: true }), add = (files) => page.getByTestId('import-files').setInputFiles(files)
  const home = async () => { await page.goto(`${BASE}/import`); await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor() }
  const library = () => page.evaluate(async () => { const { useLibrary } = await window.__mod('/src/stores/library.ts'); return useLibrary.getState().assets.filter((a) => !a.hidden).map((a) => ({ name: a.name, type: a.type, mime: a.mime, width: a.width, height: a.height })) })

  await step('the page is in the navigation and every kind is looked at first', async () => {
    await page.goto(BASE)
    await page.getByRole('link', { name: 'Import', exact: true }).first().click()
    await page.getByRole('heading', { name: 'Import', level: 1 }).waitFor()
    await add(['photo.heic', 'scan.tif', 'drawing.bmp', 'icon.ico', 'plan.rtf', 'report.odt'].map(own))
    for (const [n, size] of [['photo.heic', '320 x 200'], ['scan.tif', '200 x 120'], ['drawing.bmp', '160 x 100'], ['icon.ico', '256 x 256']]) await card(n).getByText(size).waitFor()
    await card('plan.rtf').getByText('Garden plan').waitFor()
    await card('report.odt').getByText('Trip report').waitFor()
    await card('scan.tif').getByRole('button', { name: '1 thing to know' }).click()
    await card('scan.tif').getByText('It has 2 pages. The first one was used.').waitFor()
    equal((await library()).length, 0, 'files in the library before anything is imported')
  })
  await step('all of them are imported, and the pictures look right', async () => {
    for (const n of ['photo.heic', 'scan.tif', 'drawing.bmp', 'icon.ico']) await card(n).getByRole('combobox', { name: 'Import as' }).selectOption('library')
    await page.getByRole('button', { name: 'Import all 6' }).click()
    await until(async () => (await page.getByText('Added to your library').count()) === 4 && (await page.getByText('Editable document', { exact: true }).count()) === 2, 'six imports', 40000)
    const kept = await library()
    equal(['photo.jpg', 'scan.png', 'drawing.png', 'icon.png'].map((n) => { const a = kept.find((x) => x.name === n); return a && [a.width, a.height, a.mime] }), [[320, 200, 'image/jpeg'], [200, 120, 'image/png'], [160, 100, 'image/png'], [256, 256, 'image/png']], 'pictures in the library')
    const points = await page.evaluate(async () => {
      const { useLibrary } = await window.__mod('/src/stores/library.ts'), { getAsset } = await window.__mod('/src/services/assets.ts'), out = {}
      for (const n of ['photo.jpg', 'scan.png', 'drawing.png', 'icon.png']) { const a = useLibrary.getState().assets.find((x) => x.name === n), b = await createImageBitmap((await getAsset(a.id)).blob), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d'); g.drawImage(b, 0, 0); out[n] = [[0.2, 0.2], [0.75, 0.75], [0.9, 0.1]].map(([x, y]) => [...g.getImageData(b.width * x, b.height * y, 1, 1).data]) }
      return out
    })
    const like = (p, want) => p.every((v, i) => Math.abs(v - want[i]) < 14)
    for (const [n, [pink, green, rest]] of Object.entries(points)) {
      check(like(pink, [255, 79, 203, 255]) && like(green, [20, 160, 90, 255]), `colours of ${n}: ${JSON.stringify([pink, green])}`)
      check(['scan.png', 'icon.png'].includes(n) ? rest[3] === 0 : like(rest, [113, 0, 214, 255]), `the third point of ${n}: ${rest}`)
    }
  })
  await step('a document opens with its headings, lists, table and picture', async () => {
    await card('report.odt').getByRole('button', { name: 'Open' }).click()
    await page.waitForURL(/\/document\//)
    const body = page.locator('.ProseMirror')
    await body.getByRole('heading', { name: 'Trip report' }).waitFor()
    equal([await body.locator('ol li').count(), await body.locator('table td').count(), await body.locator('strong').first().innerText(), await body.locator('figure, [data-asset]').count() > 0, await body.locator('[data-page-break], .doc-break').count()], [2, 2, 'north', true, 1], 'what the document holds')
  })
  await step('chosen slides of a presentation come in, with another font for the missing one', async () => {
    await home()
    await add({ name: 'Talk.pptx', mimeType: '', buffer: deck() })
    const c = card('Talk.pptx')
    await c.getByText('3 slides').waitFor()
    await c.getByRole('button', { name: '1 thing to know' }).click()
    await c.getByText('1 SmartArt diagram will be left out').waitFor()
    equal(await c.getByLabel('Gotham').inputValue(), 'Montserrat', 'the font that was suggested')
    await c.getByLabel('Gotham').selectOption('Oswald')
    await c.getByRole('textbox', { name: 'Slides' }).fill('9')
    await c.getByText('Write pages from 1 to 3').waitFor()
    check(await c.getByRole('button', { name: 'Import', exact: true }).isDisabled(), 'a page that is not there cannot be imported')
    await c.getByRole('textbox', { name: 'Slides' }).fill('2-3')
    await c.getByRole('button', { name: 'Import', exact: true }).click()
    await c.getByRole('button', { name: 'Open' }).click()
    await page.waitForURL(/\/design\//)
    await ready(page)
    const got = await page.evaluate(async () => { const { useEditor } = await window.__mod('/src/stores/editor.ts'); return useEditor.getState().pages.map((p) => p.objects.map((o) => [o.text, o.fontFamily])) })
    equal(got, [[['Second slide', 'Oswald']], [['Third slide', 'Oswald']]], 'the two slides')
  })
  await step('files that cannot be opened say why, and what to do', async () => {
    await home()
    await add([{ name: 'empty.png', mimeType: '', buffer: Buffer.alloc(0) }, { name: 'logo.psd', mimeType: '', buffer: Buffer.from('8BPS\0\x01junk') }, { name: 'fake.pdf', mimeType: '', buffer: Buffer.from([77, 90, 144, 0, 3, 0]) }, { name: 'cut.docx', mimeType: '', buffer: Buffer.from('PK\x03\x04 cut off here') }])
    await card('empty.png').getByRole('alert').getByText('The file is empty').waitFor()
    await card('fake.pdf').getByRole('alert').getByText('not those of a PDF file').waitFor()
    await card('cut.docx').getByRole('alert').getByText('damaged').waitFor()
    check(await card('fake.pdf').getByRole('button', { name: 'Import', exact: true }).count() === 0, 'there is nothing to import')
  })
  await step('a picture with the wrong ending is opened as what it is', async () => {
    const png = (await media(page))['photo.png'], { readFileSync } = await import('node:fs')
    await add({ name: 'wrong.jpg', mimeType: 'image/jpeg', buffer: typeof png === 'string' ? readFileSync(png) : png.buffer ?? png })
    await card('wrong.jpg').getByRole('button', { name: '1 thing to know' }).click()
    await card('wrong.jpg').getByText('The name says JPG, but it is a PNG file').waitFor()
    await card('wrong.jpg').getByRole('combobox', { name: 'Import as' }).selectOption('background')
    await card('wrong.jpg').getByRole('button', { name: 'Import', exact: true }).click()
    await card('wrong.jpg').getByRole('button', { name: 'Open' }).waitFor()
  })
  await step('the history stays after a refresh, can be searched and opens what was made', async () => {
    await page.goto(`${BASE}/import?view=history`)
    await page.getByText('Talk.pptx', { exact: true }).waitFor()
    await page.getByRole('radio', { name: 'Not imported' }).or(page.getByRole('button', { name: 'Not imported' })).first().click()
    await page.getByText('fake.pdf', { exact: true }).waitFor()
    equal(await page.getByText('Talk.pptx', { exact: true }).count(), 0, 'a good import among the failed ones')
    await page.getByRole('radio', { name: 'All', exact: true }).or(page.getByRole('button', { name: 'All', exact: true })).first().click()
    await page.getByRole('textbox', { name: 'Search the history' }).fill('talk')
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await page.waitForURL(/\/design\//)
    await ready(page)
  })
  await step('the list of supported files answers what to do', async () => {
    await page.goto(`${BASE}/import?view=formats`)
    await page.getByRole('textbox', { name: 'Search kinds of files' }).fill('.key')
    await page.getByText('In Keynote, choose File, Export To, PowerPoint.').waitFor()
  })
}
