import { describe, expect, it } from 'vitest'
import { build, headerText, message, pictureBase } from '@/features/email/export'
import { forPerson } from '@/features/email/merge'
import { block, emptyEmail } from '@/features/email/model'
import { guess, nameOfPerson, personOf } from '@/features/email/people'
import { rich } from '@/features/email/rich'

/* The messages and lists around an email. The pictures need a browser and are tested there. */

const decode = (h: string) => h.split('\r\n ').map((p) => { const m = /^=\?UTF-8\?B\?([^?]*)\?=$/.exec(p); return m ? Buffer.from(m[1], 'base64').toString('utf8') : p }).join('')

describe('a message mail programs open', () => {
  it('writes a subject every mail program reads, whatever letters it has', () => {
    expect(headerText('Spring news')).toBe('Spring news')
    for (const s of ['Día de la tienda ☀️ 50% menos', '春のニュース'.repeat(9), `Long ${'word '.repeat(40)}end`, '=?UTF-8?B?eA==?= looks coded']) {
      const h = headerText(s)
      expect(decode(h)).toBe(s.trim()); for (const line of h.split('\r\n')) expect(line.length).toBeLessThanOrEqual(76)
    }
  })
  it('lets nobody add a line of their own to the headers', () => {
    expect(headerText('Hi\r\nBcc: all@home.example')).not.toMatch(/[\r\n]/)
    const m = message({ html: '<p>x</p>', text: 'x', subject: 'a\nBcc: b@c.example' }, [], 'me@home.example>\r\nBcc: b@c.example')
    expect(m).not.toMatch(/^Bcc:/m); expect(m).not.toMatch(/^To:/m)
  })
  it('holds the text, the page and the pictures, each in its own part', () => {
    const doc = { ...emptyEmail(), subject: 'Hello {{first_name}}', blocks: [block('text', { text: rich('Good morning {{first_name}}'), look: {} })] }, b = build(doc, forPerson({ first_name: 'Zoë' }), () => '')
    const m = message(b, [{ cid: 'picture1@email', name: 'sun.png', mime: 'image/png', data: new Uint8Array(200).fill(7) }], 'me@home.example', new Date('2027-01-01T09:00:00Z'))
    expect(m).toContain('X-Unsent: 1\r\nTo: me@home.example\r\n'); expect(m).toContain('Date: Fri, 01 Jan 2027 09:00:00 +0000'); expect(decode(/^Subject: (.*(?:\r\n .*)*)/m.exec(m)![1])).toBe('Hello Zoë')
    const mark = /boundary="(canvio_1[^"]+)"/.exec(m)![1], parts = m.split(`--${mark}`); expect(parts).toHaveLength(4); expect(parts[3]).toBe('--\r\n'); expect(parts[2]).toContain('Content-ID: <picture1@email>')
    const text = /text\/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([^-]*)/.exec(m)![1]; expect(Buffer.from(text, 'base64').toString('utf8')).toContain('Good morning Zoë')
    for (const line of m.split('\r\n')) expect(line.length).toBeLessThan(200)
  })
})

describe('the folder with pictures on a website', () => {
  it('takes an address with or without https, and nothing else', () => {
    expect(pictureBase('www.shop.example/mail/')).toBe('https://www.shop.example/mail'); expect(pictureBase('http://shop.example')).toBe('http://shop.example')
    for (const bad of ['', undefined, 'javascript:alert(1)', 'data:text/html,x', 'localhost', 'https://shop.example/?a=1', 'not an address']) expect(pictureBase(bad)).toBe('')
  })
})

describe('people from a list', () => {
  const fields = emptyEmail().fields
  it('finds the columns by what they are usually called, and keeps an earlier choice', () => {
    expect(guess(fields, ['Given name', 'Surname', 'E-mail', 'Organisation', 'Role'])).toEqual({ first_name: 'Given name', last_name: 'Surname', email: 'E-mail', company: 'Organisation', job_title: 'Role' })
    expect(guess(fields, ['First name', 'Nickname'], { first_name: 'Nickname', email: 'Gone' })).toEqual({ first_name: 'Nickname' })
  })
  it('reads one row as one person, with the full name worked out', () => {
    const list = { columns: ['Given name', 'Surname', 'E-mail'] }, match = { first_name: 'Given name', last_name: 'Surname', email: 'E-mail', company: 'Not there' }, p = personOf(match, list, ['Maya', 'Cruz', 'maya@home.example'])
    expect(p).toMatchObject({ first_name: 'Maya', last_name: 'Cruz', full_name: 'Maya Cruz', email: 'maya@home.example' }); expect(p.company).toBeUndefined()
    expect(nameOfPerson(p, 0)).toBe('Maya Cruz'); expect(nameOfPerson({}, 4)).toBe('Row 5')
  })
})
