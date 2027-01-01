import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { EmailBlock, EmailDoc } from '@/types'
import { checkEmail, fieldsUsed, linksOf, validateHtml, wrongLink } from '@/features/email/checks'
import { picturesIn, renderBlock, renderEmail } from '@/features/email/html'
import { asWritten, brokenTags, cleanHref, complete, fieldKey, fill, forPerson, forService, samplePerson } from '@/features/email/merge'
import { PIECES, block, box, change, cleanEmail, cta, each, emptyEmail, find, fresh, heading, insert, listAt, move, section, spotOf, unsubscribe, words } from '@/features/email/model'
import { renderText } from '@/features/email/plainText'
import { cleanRich, plain, rich } from '@/features/email/rich'
import { CATEGORIES, EMAIL_TEMPLATES, STARTS, emailTemplate } from '@/features/email/templates'

const has = { has: () => true }
const src = () => 'images/a.jpg'
const doc = (...blocks: EmailBlock[]): EmailDoc => emptyEmail({ subject: 'Hello', preview: 'A preview', blocks })

describe('templates', () => {
  it('cover every category, with pictures that exist', () => {
    expect(EMAIL_TEMPLATES.length).toBeGreaterThanOrEqual(24)
    expect(new Set(EMAIL_TEMPLATES.map((t) => t.category))).toEqual(new Set(CATEGORIES))
    expect(new Set(EMAIL_TEMPLATES.map((t) => t.id)).size).toBe(EMAIL_TEMPLATES.length)
    for (const s of STARTS) { expect(existsSync(`public/brand/email/${s.art}-square.webp`)).toBe(true); if (s.template) expect(emailTemplate(s.template)).toBeTruthy() }
  })
  it.each(EMAIL_TEMPLATES.map((t) => [t.id, t] as const))('%s is complete and valid', (_id, t) => {
    const d = t.make()
    expect(cleanEmail(JSON.parse(JSON.stringify(d)))).toEqual(d)
    for (const u of picturesIn(d).values()) if (u.kind === 'file') expect(existsSync(`public/brand/email/${u.assetId.slice(4)}.webp`), u.assetId).toBe(true)
    expect(validateHtml(renderEmail(d, { picture: src }))).toEqual([])
    // All that may be left to do is adding one's own addresses and details.
    expect(checkEmail(d, has).filter((i) => i.level !== 'tip' && !['link', 'address'].includes(i.rule)).map((i) => `${i.rule}: ${i.text} (${i.fix})`)).toEqual([])
  })
})

describe('the HTML', () => {
  it('is made of tables with the looks on the elements, and no scripts', () => {
    const html = renderEmail(emailTemplate('weekend-sale')!.make(), { picture: src })
    expect(html).toContain('role="presentation"')
    expect(html).not.toMatch(/<script|<div class="mail|data-block|data-text|data-col|flex|position:/)
    expect(html.match(/<!--\[if mso\]>/g)!.length).toBe(html.match(/<!\[endif\]-->/g)!.length - (html.match(/<!--<!\[endif\]-->/g)?.length ?? 0))
  })
  it('stacks columns on phones and keeps them side by side when asked', () => {
    const two = (stack: boolean) => renderEmail(doc(section('S', [[words('A')], [words('B')]], { stack })), { picture: src })
    expect(two(true).match(/class="col"/g)).toHaveLength(2)
    expect(two(false)).not.toContain('class="col"')
  })
  it('escapes everything people write, also from a spreadsheet', () => {
    const d = doc(words('Hi {{first_name}} <b>&'), cta('{{company}}', 'https://shop.test/?n={{first_name}}'))
    const html = renderEmail(d, { picture: src, tag: forPerson({ first_name: '<script>x</script>', company: '*|X|*"><img src=x onerror=1>' }) })
    expect(html).not.toMatch(/<script|<img/)
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('n=%3Cscript%3Ex%3C%2Fscript%3E')
    expect(renderEmail(doc(words('{{first_name}}')), { picture: src, tag: forPerson({ first_name: '{{raw}}<i>' }) })).toContain('{{raw}}&lt;i&gt;')
  })
  it('leaves out blocks without content, and shows holes in the editor only', () => {
    const empty = block('image', { pic: null, width: 100, align: 'center', href: '' })
    expect(renderEmail(doc(empty), { picture: src })).not.toContain('Add a picture')
    expect(renderBlock(doc(empty), empty, { picture: src, edit: {} })).toContain('Add a picture')
  })
  it('catches what email programs cannot handle', () => {
    expect(validateHtml('<!DOCTYPE html><html><body><script>1</script><p onclick="x">a</body></html>').join(' ')).toMatch(/remove <script>.*script on it/)
    expect(validateHtml('<!DOCTYPE html><html><body><a href="javascript:1">a</a></body></html>').join()).toContain('opens a script')
    expect(validateHtml('<!DOCTYPE html><html><body><div><p>a</div></body></html>')).not.toEqual([])
  })
})

describe('fields', () => {
  const d = doc(words('x'))
  it('become each service\'s own tags, with the fallback', () => {
    const t = (tag: ReturnType<typeof forService>) => fill(d, 'Hi {{first_name}}, {{company|you}}', tag, 'text')
    expect(t(forService('mailchimp'))).toBe('Hi *|IF:FNAME|**|FNAME|**|ELSE:|*there*|END:IF|*, *|IF:COMPANY|**|COMPANY|**|ELSE:|*you*|END:IF|*')
    expect(t(forService('brevo'))).toBe('Hi {{ contact.FIRSTNAME | default : "there" }}, {{ contact.COMPANY | default : "you" }}')
    expect(t(forService('sendgrid'))).toBe('Hi {{insert first_name "default=there"}}, {{insert company "default=you"}}')
    expect(t(asWritten)).toBe('Hi {{first_name|there}}, {{company|you}}')
    expect(fill(d, '{{first_name}}', forService('mailchimp'), 'subject')).toBe('*|FNAME|*')
  })
  it('give every service its own unsubscribe link', () => {
    const html = (s: 'mailchimp' | 'brevo' | 'sendgrid') => renderEmail(doc(unsubscribe()), { picture: src, tag: forService(s) })
    expect(html('mailchimp')).toContain('href="*|UNSUB|*"')
    expect(html('brevo')).toContain('href="{{ unsubscribe }}"')
    expect(html('sendgrid')).toContain('href="{{{unsubscribe}}}"')
  })
  it('fill names in from each other and fall back', () => {
    expect(complete({ full_name: 'Ana Maria Cruz' })).toMatchObject({ first_name: 'Ana', last_name: 'Maria Cruz' })
    expect(complete({ first_name: 'Ana', last_name: 'Cruz' }).full_name).toBe('Ana Cruz')
    expect(fill(d, 'Hi {{first_name}}', forPerson({}), 'text')).toBe('Hi there')
    expect(fill(d, 'Hi {{first_name}}', forPerson(samplePerson(d)), 'text')).toBe('Hi Maria')
  })
  it('are found, also when they are broken', () => {
    expect(fieldsUsed(doc(heading('{{company}}'), cta('a', 'https://a.test/{{email}}'))).sort()).toEqual(['company', 'email'])
    expect(brokenTags('Hi {{first name}} and {{last_name}}')).toEqual(['{{first name}}'])
    expect(fieldKey('Étage / Floor 2')).toBe('etage_floor_2')
  })
  it('do not open anything but web, mail and phone links', () => {
    for (const bad of ['javascript:alert(1)', ' java\nscript:1', 'data:text/html,x', 'vbscript:x', '"><script>', 'file:///c:/x']) expect(cleanHref(bad), bad).toBe('')
    expect(cleanHref('shop.test/a')).toBe('https://shop.test/a')
    expect(cleanHref('me@shop.test')).toBe('mailto:me@shop.test')
    expect(cleanHref('{{unsubscribe_link}}')).toBe('{{unsubscribe_link}}')
  })
})

describe('blocks', () => {
  it('include every kind that was asked for', () => {
    for (const id of ['heading', 'paragraph', 'rich', 'image', 'logo', 'button', 'divider', 'spacer', 'social', 'video', 'product', 'gallery', 'columns2', 'columns3', 'header', 'footer', 'nav', 'cta', 'contact', 'unsubscribe']) expect(PIECES.some((p) => p.id === id), id).toBe(true)
    for (const p of PIECES) { const d = doc(p.make()); expect(cleanEmail(JSON.parse(JSON.stringify(d))).blocks, p.id).toEqual(d.blocks); expect(validateHtml(renderEmail(d, { picture: src })), p.id).toEqual([]) }
  })
  it('move between the email and columns, but sections never nest', () => {
    const a = words('a'), b = words('b'), s = section('S', [[words('c')], []]), t = section('T', [[]]), list = [a, b, s, t]
    let out = move(list, a.id, { parent: s.id, col: 1, index: 0 })
    expect(spotOf(out, a.id)).toEqual({ parent: s.id, col: 1, index: 0 })
    out = move(out, a.id, { parent: null, col: 0, index: 1 })
    expect(out.map((x) => x.id)).toEqual([b.id, a.id, s.id, t.id])
    expect(move(out, t.id, { parent: s.id, col: 0, index: 0 })).toBe(out)
    expect(move(list, a.id, { parent: null, col: 0, index: 1 })).toBe(list)
    expect(move(list, a.id, { parent: null, col: 0, index: 2 }).map((x) => x.id)).toEqual([b.id, a.id, s.id, t.id])
  })
  it('keep the parts that did not change, so only one block is drawn again', () => {
    const a = words('a'), s = section('S', [[words('c')], [words('d')]]), list = [a, s], c = listAt(list, { parent: s.id, col: 0 })[0]
    const out = change(list, c.id, (b) => ({ ...b, hide: 'phone' }))
    expect(out[0]).toBe(a); expect(out[1]).not.toBe(s); expect((out[1] as typeof s & { cols: EmailBlock[][] }).cols[1]).toBe((s as typeof s & { cols: EmailBlock[][] }).cols[1])
    expect(change(list, 'nobody', () => null)).toBe(list)
    expect(find(insert(list, [fresh(s)], { parent: null, col: 0, index: 0 }), c.id)).toBe(c)
    expect([...each([fresh(s)])].some((x) => [...each(list)].some((y) => y.id === x.id))).toBe(false)
  })
  it('are cleaned when they come from a file', () => {
    const d = cleanEmail({ subject: 5, style: { width: 9999, page: 'red;}</style>', fontFamily: 'A";x' }, blocks: [{ type: 'script' }, null, { type: 'text', id: 'a b', box: { bg: 'url(x)' }, text: { type: 'doc', content: [{ type: 'iframe' }, { type: 'paragraph', content: [{ type: 'text', text: 'ok', marks: [{ type: 'link', attrs: { href: 'javascript:1' } }, { type: 'textStyle', attrs: { color: 'red;x' } }] }] }] } }, { type: 'columns', cols: [[{ type: 'columns', cols: [[]] }, { type: 'spacer', height: -4 }]] }, { type: 'image', pic: { assetId: '../x"' } }] })
    expect(d).toMatchObject({ subject: '', style: { width: 800, page: '#f4f1f8', fontFamily: 'Arial' } })
    expect(d.blocks.map((b) => b.type)).toEqual(['text', 'columns', 'image'])
    expect(JSON.stringify(d)).not.toMatch(/javascript|url\(|iframe|red;/)
    expect(d.blocks[2]).toMatchObject({ pic: null })
    expect(cleanRich('x')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
    const twice = cleanEmail({ blocks: [{ type: 'spacer', id: 'a', height: 1 }, { type: 'spacer', id: 'a', height: 1 }] })
    expect(twice.blocks[0].id).not.toBe(twice.blocks[1].id)
  })
})

describe('checks', () => {
  const rules = (d: EmailDoc, f = has as Parameters<typeof checkEmail>[1]) => checkEmail(d, f).map((i) => i.rule)
  it('find links that lead nowhere', () => {
    expect(wrongLink('')).toBeTruthy(); expect(wrongLink('https://localhost/x')).toBeTruthy(); expect(wrongLink('https://example.com')).toBeTruthy(); expect(wrongLink('mailto:me@')).toBeTruthy()
    expect(wrongLink('https://shop.test/a?b={{first_name}}')).toBe(''); expect(wrongLink('tel:+639170000000')).toBe('')
    const d = doc(cta('Go'), words('[here](https://ok.test) text'))
    expect(checkEmail(d, has).find((i) => i.rule === 'link')).toMatchObject({ level: 'error', block: d.blocks[0].id })
    expect(linksOf(d)).toHaveLength(2)
  })
  it('ask for descriptions, a way to unsubscribe and readable colours', () => {
    const pic = { assetId: 'a', alt: '', w: 10, h: 10 }, img = block('image', { pic, width: 100, align: 'center', href: '' })
    expect(rules(doc(img))).toContain('alt')
    expect(rules(doc(block('image', { pic: { ...pic, decor: true }, width: 100, align: 'center', href: '' })))).not.toContain('alt')
    expect(rules(doc(img), { has: () => false })).toContain('asset')
    expect(rules({ ...doc(words('a')), marketing: true })).toContain('unsubscribe')
    expect(rules({ ...doc(words('a'), unsubscribe()), marketing: true })).not.toContain('unsubscribe')
    expect(rules(doc(words('pale', { color: '#cccccc' })))).toContain('contrast')
    expect(rules(doc(words('dark on dark', {}, box(10, 32, 10, { bg: '#222222' }))))).toContain('contrast')
    expect(rules(doc(words('tiny', { size: 9 })))).toContain('size')
  })
  it('notice fields that do not exist, have no fallback or no column', () => {
    expect(checkEmail(doc(words('{{shoe_size}}')), has).find((i) => i.rule === 'field')?.level).toBe('error')
    expect(rules(doc(words('{{last_name}}')))).toContain('field')
    expect(rules(doc(words('{{last_name|friend}}')))).not.toContain('field')
    const d = { ...doc(words('{{company}}')), people: { id: 's', sheet: 'a', match: { company: 'Firm' } } }
    expect(rules(d, { ...has, columns: ['Firm'] })).not.toContain('field')
    expect(rules(d, { ...has, columns: ['Other'] })).toContain('field')
  })
  it('warn about columns that are too narrow for their words on a phone', () => {
    const two = (word: string, stack: boolean) => rules(doc(section('S', [[words(word, {}, box(4, 0))], [words('b')]], { widths: [25, 75], stack })))
    expect(two('Incomprehensible', false)).toContain('phone'); expect(two('Incomprehensible', true)).not.toContain('phone'); expect(two('When', false)).not.toContain('phone')
  })
  it('warn before Gmail cuts the email off', () => expect(rules(doc(...Array.from({ length: 260 }, () => words('Some words that take up room. '.repeat(8)))))).toContain('weight'))
})

describe('plain text', () => {
  it('keeps the words, lists and addresses', () => {
    const t = renderText(doc(heading('Title', 1), words('Hi {{first_name}}\n\n- one\n- two'), cta('Go', 'https://a.test/x')), forPerson({ first_name: 'Ana' }))
    expect(t).toContain('Title\n====='); expect(t).toContain('Hi Ana'); expect(t).toContain('- one\n- two'); expect(t).toContain('Go: https://a.test/x')
    expect(plain(rich('a **b** [c](https://x.test)'))).toBe('a b c')
  })
})
