import { check, download, equal, newDesign, ready, state, until } from '../helpers.mjs'

const ascii = (b, a, z) => b.subarray(a, z).toString('latin1')

export default async function ({ page }, step) {
  const save = async (format, before) => {
    await page.getByRole('button', { name: 'Download', exact: true }).first().click()
    const d = page.getByRole('dialog')
    await d.getByRole('radio', { name: new RegExp(`^${format}`) }).click()
    if (before) await before(d)
    const f = await download(page, () => d.getByRole('button', { name: `Download ${format}` }).click())
    await d.waitFor({ state: 'detached' })
    return f
  }
  const one = (d) => d.getByRole('button', { name: 'Current' }).click()
  const size = (data, type) => page.evaluate(async ([b, type]) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type }))
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
    return { w: bmp.width, h: bmp.height, corner: [...g.getImageData(3, 3, 1, 1).data], middle: [...g.getImageData(c.width * 0.2, c.height * 0.4, 1, 1).data] }
  }, [data.toString('base64'), type])

  await step('start from a template', async () => {
    await newDesign(page, 'Presentation')
    await page.getByRole('button', { name: 'Apply Classroom lesson' }).click()
    await until(async () => (await state(page)).pages.length === 4, 'four pages')
    await ready(page)
  })
  await step('PNG at full size', async () => {
    const f = await save('PNG', one)
    equal(ascii(f.data, 1, 4), 'PNG', 'signature')
    const i = await size(f.data, 'image/png')
    equal([i.w, i.h, i.corner], [1920, 1080, [205, 187, 255, 255]], 'image')
  })
  await step('PNG at double size with a clear background', async () => {
    const f = await save('PNG', async (d) => { await one(d); await d.getByLabel('Size').fill('2'); await d.getByText('Transparent background').click() })
    const i = await size(f.data, 'image/png')
    equal([i.w, i.h, i.corner[3]], [3840, 2160, 0], 'image')
  })
  await step('the last settings are remembered with the design', async () => {
    await page.getByRole('button', { name: 'Download', exact: true }).first().click()
    const d = page.getByRole('dialog')
    check(await d.getByRole('radio', { name: /^PNG/ }).isChecked(), 'format')
    equal(await d.getByLabel('Size').inputValue(), '2', 'size')
    check(await d.getByLabel('Transparent background').isChecked(), 'clear background')
    await d.getByLabel('Transparent background').uncheck({ force: true })
    await d.getByRole('button', { name: 'Close' }).click()
  })
  await step('JPG', async () => {
    const f = await save('JPG', async (d) => { await one(d); await d.getByLabel('Size').fill('1') })
    equal([f.data[0], f.data[1]], [0xff, 0xd8], 'signature')
    equal((await size(f.data, 'image/jpeg')).w, 1920, 'width')
  })
  await step('SVG with embedded fonts', async () => {
    const f = await save('SVG', one)
    const s = f.data.toString()
    check(s.includes('<svg') && s.includes('viewBox="0 0 1920 1080"'), 'svg markup')
    check(s.includes('@font-face') && !s.includes('blob:'), 'fonts are inside the file')
  })
  await step('PNG of all pages as a zip', async () => {
    const f = await save('PNG')
    check(f.name.endsWith('.zip') && ascii(f.data, 0, 2) === 'PK', f.name)
  })
  await step('PDF with every page', async () => {
    const f = await save('PDF')
    equal(ascii(f.data, 0, 5), '%PDF-', 'signature')
    equal((f.data.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length, 4, 'pages')
  })
  await step('PPTX with editable text', async () => {
    const f = await save('PPTX')
    const { unzipSync, strFromU8 } = await import('fflate')
    const z = unzipSync(new Uint8Array(f.data))
    equal(Object.keys(z).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).length, 4, 'slides')
    check(strFromU8(z['ppt/slides/slide2.xml']).includes('Three words to know'), 'text is text')
    check(Object.entries(z).some(([k, v]) => k.startsWith('ppt/notesSlides/') && strFromU8(v).includes('Have the class repeat')), 'speaker notes')
  })
  await step('GIF', async () => {
    await page.evaluate(() => window.__editor && 0)
    await page.evaluate(async () => { const { useEditor } = await window.__mod('/src/stores/editor.ts'); useEditor.getState().pages.forEach((p) => window.__editor.patchPage(p.id, { duration: 1 })) })
    const f = await save('GIF', async (d) => { await one(d); await d.getByLabel('Size').fill('0.5') })
    equal(ascii(f.data, 0, 3), 'GIF', 'signature')
    check(f.data.length > 5000, 'has content')
  })
  await step('MP4 with transitions', async () => {
    const f = await save('MP4', (d) => d.getByLabel('Size').fill('0.5'))
    equal(ascii(f.data, 4, 8), 'ftyp', 'signature')
    const v = await page.evaluate(async (b) => { const e = document.createElement('video'); e.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: 'video/mp4' })); await new Promise((r, j) => { e.onloadedmetadata = r; e.onerror = () => j(new Error('not playable')) }); return { d: e.duration, w: e.videoWidth } }, f.data.toString('base64'))
    check(v.w === 960 && v.d > 3.5 && v.d < 7, JSON.stringify(v))
  })
}
