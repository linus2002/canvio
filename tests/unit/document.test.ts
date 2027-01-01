import { Packer } from 'docx'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildDocx } from '@/features/documents/exportDocx'
import { pageCss } from '@/features/documents/exportHtml'
import { nearestWeight } from '@/features/documents/exportPdf'
import { cardSize, MIN_TEXT, pageLines, paperFor, paperSize, PAPERS, safeMargins, sheetOf } from '@/features/documents/geometry'
import { pictureBlock } from '@/features/documents/importDocument'
import { markdownToHtml, textToHtml } from '@/features/documents/markdown'
import { listLabel } from '@/features/documents/ops'
import { cleanPicture, safeLink, toDocument, toPoints, type Json } from '@/features/documents/schema'
import { emptyDocument } from '@/stores/library'
import type { DocumentSettings } from '@/types'

const settings = (patch: Partial<DocumentSettings> = {}): DocumentSettings => ({ ...emptyDocument().settings, ...patch })

describe('page geometry', () => {
  it('finds the paper again from the size on a project card', () => {
    for (const paper of Object.keys(PAPERS) as DocumentSettings['paper'][]) for (const orientation of ['portrait', 'landscape'] as const) {
      const { width, height } = cardSize({ paper, orientation })
      expect(paperFor(width, height)).toEqual({ paper, orientation })
    }
  })
  it('always leaves room for text', () => {
    for (const orientation of ['portrait', 'landscape'] as const) {
      const s = settings({ paper: 'a5', orientation, margins: { top: 500, right: 90, bottom: 500, left: 90 } })
      const m = safeMargins(s), { w, h } = paperSize(s)
      expect(w - m.left - m.right).toBeGreaterThanOrEqual(MIN_TEXT - 0.001)
      expect(h - m.top - m.bottom).toBeGreaterThanOrEqual(MIN_TEXT - 0.001)
      expect(sheetOf(s).textHeight).toBeGreaterThan(0)
    }
    expect(safeMargins(settings({ margins: { top: NaN, right: -5, bottom: 10, left: 10 } }))).toEqual({ top: 0, right: 0, bottom: 10, left: 10 })
  })
  it('places the header, footer and page number', () => {
    const s = settings({ header: 'Report', footer: 'Team', footerAlign: 'left', numbers: 'right', numberStart: 5, cleanFirst: true })
    expect(pageLines(s, 0)).toEqual({ header: [], footer: [] })
    expect(pageLines(s, 1)).toEqual({ header: [['left', 'Report']], footer: [['left', 'Team'], ['right', '6']] })
    expect(pageLines({ ...s, numbers: 'left' }, 1).footer).toEqual([['left', 'Team  ·  6']])
    expect(pageLines({ ...s, cleanFirst: false }, 0).footer[1]).toEqual(['right', '5'])
  })
})

describe('markdown', () => {
  it('reads headings, emphasis, code and links', () => {
    expect(markdownToHtml('# One\n\nTwo\n---\n\n**b** *i* ~~s~~ `x<y` [a](https://a.example)')).toBe(
      '<h1>One</h1><h2>Two</h2><p><strong>b</strong> <em>i</em> <s>s</s> <code>x&lt;y</code> <a href="https://a.example">a</a></p>')
    expect(markdownToHtml('snake_case_name and \\*stars\\*')).toBe('<p>snake_case_name and *stars*</p>')
  })
  it('reads nested, numbered and task lists', () => {
    expect(markdownToHtml('- a\n  - b\n- c')).toBe('<ul><li><p>a</p><ul><li><p>b</p></li></ul></li><li><p>c</p></li></ul>')
    expect(markdownToHtml('3. x\n4. y')).toBe('<ol start="3"><li><p>x</p></li><li><p>y</p></li></ol>')
    expect(markdownToHtml('- [ ] a\n- [x] b')).toContain('<p>☑ b</p>')
  })
  it('reads tables with alignment and short rows', () => {
    const html = markdownToHtml('| A | B |\n|---|--:|\n| 1 | 2 |\n| 3 |')
    expect(html.match(/<tr>/g)).toHaveLength(3)
    expect(html).toContain('<th><p style="text-align:right">B</p></th>')
    expect(html).toContain('<td><p>3</p></td><td><p style="text-align:right"></p></td>')
  })
  it('never lets a file add its own markup', () => {
    const html = markdownToHtml('<script>alert(1)</script>\n\n[x](https://a.example"onclick="y)\n\n![p](https://a.example/p.png)')
    expect(html).not.toMatch(/<script|"onclick="|src=/)
    expect(textToHtml('a <b>\nc\n\n\nd')).toBe('<p>a &lt;b&gt;<br>c</p><p>d</p>')
    expect(textToHtml('')).toBe('<p></p>')
  })
})

describe('document model', () => {
  it('keeps sizes in points', () => {
    expect(['16px', '12pt', '2em', '9999pt', 'big'].map(toPoints)).toEqual([12, 12, 22, 300, null])
  })
  it('only accepts safe links', () => {
    expect(['https://a.example', 'a.example/b', 'me@a.example', '#top'].map(safeLink)).toEqual(['https://a.example', 'https://a.example/b', 'mailto:me@a.example', '#top'])
    expect(['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'file:///c:/x', ''].map(safeLink)).toEqual([null, null, null, null, null])
  })
  it('cleans pictures and moves page settings out of the content', () => {
    expect(cleanPicture({ assetId: 'a"><b', width: 900, ratio: 'x' })).toEqual({ assetId: 'ab', width: 100, ratio: 1.5, align: 'center', alt: '', link: null })
    const s = settings({ paper: 'letter' })
    expect(toDocument({ type: 'doc', attrs: { settings: s }, content: [] }, settings())).toEqual({ content: { type: 'doc', content: [] }, settings: s })
    expect(pictureBlock({ id: 'p', name: 'Cat.photo.png', width: 314, height: 157 }).attrs).toMatchObject({ assetId: 'p', ratio: 2, width: 50, alt: 'Cat.photo' })
  })
  it('labels lists like the browser', () => {
    expect([1, 26, 27, 703].map((n) => listLabel(n, 'lower-alpha'))).toEqual(['a.', 'z.', 'aa.', 'aaa.'])
    expect([4, 9, 14].map((n) => listLabel(n, 'lower-roman'))).toEqual(['iv.', 'ix.', 'xiv.'])
    expect(listLabel(12, 'decimal')).toBe('12.')
  })
  it('picks the font weight a browser would', () => {
    expect([nearestWeight(600, [400, 700]), nearestWeight(500, [400, 700]), nearestWeight(300, [400, 700]), nearestWeight(900, [400])]).toEqual([700, 400, 400, 400])
  })
})

describe('HTML pages for printing', () => {
  it('cannot be broken by header text', () => {
    const css = pageCss(settings({ header: '"}</style><script>', numbers: 'center', numberStart: 3, cleanFirst: true }))
    expect(css).not.toMatch(/<|<\/style/)
    expect(css).toContain('counter-reset:page 2')
    expect(css).toContain('@page :first{@top-left{content:none}@bottom-center{content:none}}')
    expect(css.split('{').length).toBe(css.split('}').length)
  })
})

// Building a zip file can take a while on a busy computer.
describe('Word file', { timeout: 30_000 }, () => {
  const p = (text: string): Json => ({ type: 'paragraph', content: [{ type: 'text', text }] })
  const cell = (text: string, type = 'tableCell'): Json => ({ type, content: [p(text)] })
  const table = (look: string | null): Json => ({ type: 'table', attrs: { look }, content: [{ type: 'tableRow', content: [cell('H', 'tableHeader'), cell('I', 'tableHeader')] }, { type: 'tableRow', content: [cell('1'), cell('2')] }] })
  const build = async (content: Json[], patch: Partial<DocumentSettings> = {}) => {
    const file = unzipSync(await Packer.toBuffer(await buildDocx({ content: { type: 'doc', content }, settings: settings(patch) }, 'Test', async () => null)))
    return { xml: strFromU8(file['word/document.xml']), numbering: strFromU8(file['word/numbering.xml']) }
  }
  it('has real headings that stay with the text below, and page breaks', async () => {
    const { xml } = await build([{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Head' }] }, p('One'), { type: 'pageBreak' }, p('Two')])
    expect(xml).toMatch(/<w:pStyle w:val="Heading2"\/>.*?Head/)
    expect(xml).toContain('<w:keepNext/>')
    expect(xml.match(/<w:pageBreakBefore\/>/g)).toHaveLength(1)
    expect(xml.indexOf('<w:pageBreakBefore/>')).toBeGreaterThan(xml.indexOf('One'))
  })
  it('numbers every list on its own', async () => {
    const list = (start: number): Json => ({ type: 'orderedList', attrs: { start }, content: [{ type: 'listItem', content: [p('x')] }] })
    const { xml, numbering } = await build([list(1), list(4)])
    expect(new Set([...xml.matchAll(/<w:numId w:val="(\d+)"/g)].map((m) => m[1])).size).toBe(2)
    expect(numbering).toContain('<w:start w:val="4"/>')
  })
  it('draws only the table lines the look asks for', async () => {
    const outer = (xml: string) => /<w:tblBorders>(.*?)<\/w:tblBorders>/.exec(xml)![1]
    for (const look of ['none', 'lines']) expect(outer((await build([table(look)])).xml)).not.toContain('w:val="single"')
    expect(outer((await build([table('grid')])).xml)).toContain('w:val="single"')
  })
  it('turns the paper for landscape', async () => {
    const { xml } = await build([p('x')], { orientation: 'landscape' })
    const [, w, h] = /<w:pgSz w:w="(\d+)" w:h="(\d+)" w:orient="landscape"/.exec(xml)!
    expect([Number(w), Number(h)]).toEqual([16838, 11906])
  })
})
