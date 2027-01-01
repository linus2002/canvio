import { describe, expect, it } from 'vitest'
import { METRICS, type Metric } from '../../shared/social.mjs'
import { changes, emptyDraft } from '@/features/social/draft'
import { cell, columnWidths, csv, perPeriod, rangeOf, reportTable, sum } from '@/features/social/numbers'
import { addDays, addMonths, coming, dayKey, dayOf, fromFields, showShort, startOf, toFields, zoneName } from '@/features/social/time'
import type { Account, Campaign, Numbers, NumbersPage, PostNumbers } from '@/features/social/types'
import { EMPTY_QUERY, SOCIAL_COLLECTIONS, searchTemplates } from '@/features/templates'

const NY = 'America/New_York', numbers = (n: Partial<Numbers>): Numbers => ({ ...(Object.fromEntries(METRICS.map((m) => [m, null])) as Numbers), ...n })
const post = (o: Partial<PostNumbers>): PostNumbers => ({ id: 't1', postId: 'p1', title: 'Bread', platform: 'facebook', kind: 'page', accountId: 'a1', accountName: 'Bakery', format: 'post', publishedAt: Date.UTC(2027, 2, 10, 12), url: 'https://example.test/1', note: '', campaignId: null, design: null, remoteId: '1', at: 1, none: null, numbers: numbers({}), ...o })
const account = (id: string, name: string, platform = 'facebook') => ({ id, name, platform }) as Account

describe('times in the zone of the person', () => {
  it('keeps what the clock says when summer time starts', () => {
    const at = fromFields('2027-03-13', '09:00', NY)!, next = startOf(addDays(dayOf(at, NY), 1), NY, 9)
    expect((next - at) / 3_600_000).toBe(23)
    expect(toFields(next, NY)).toEqual({ date: '2027-03-14', time: '09:00' })
  })
  it('does not take half-typed fields for a time', () => {
    expect([fromFields('0002-03-04', '09:00', NY), fromFields('2027-03-04', '', NY), fromFields('', '09:00', NY)]).toEqual([null, null, null])
  })
  it('steps over the ends of months and years', () => {
    expect([dayKey(addDays({ year: 2026, month: 12, day: 31 }, 1)), dayKey(addMonths({ year: 2027, month: 1, day: 31 }, -1)), dayKey(addDays({ year: 2028, month: 2, day: 28 }, 1))]).toEqual(['2027-01-01', '2026-12-01', '2028-02-29'])
    const r = rangeOf({ year: 2026, month: 12, day: 1 }, { year: 2026, month: 12, day: 31 }, 'UTC')
    expect([r.from, r.to]).toEqual([Date.UTC(2026, 11, 1), Date.UTC(2027, 0, 1)])
  })
  it('shortens full hours only on clocks with AM and PM', () => { expect(showShort(startOf({ year: 2027, month: 1, day: 15 }, 'UTC', 11, 0), 'UTC')).toMatch(/^11(:00|\s?AM)$/i); expect(showShort(startOf({ year: 2027, month: 1, day: 15 }, 'UTC', 11, 30), 'UTC')).toMatch(/^11:30/) })
  it('names a zone by its city', () => { expect([zoneName('America/New_York'), zoneName('America/Argentina/Buenos_Aires'), zoneName('UTC')]).toEqual(['New York time', 'Buenos Aires time', 'UTC']) })
  it('looks ahead at the repeats of a planned post, and only of a planned one', () => {
    const at = fromFields('2027-03-08', '09:00', NY)!, p = { status: 'scheduled', publishAt: at, zone: NY, repeat: { every: 'week' as const, interval: 1, days: [1, 4], until: fromFields('2027-03-22', '23:59', NY) } }
    expect(coming(p, at + 60 * 86_400_000).map((x) => toFields(x, NY))).toEqual(['11', '15', '18', '22'].map((d) => ({ date: `2027-03-${d}`, time: '09:00' })))
    expect(coming({ ...p, status: 'draft' }, at + 60 * 86_400_000)).toEqual([])
  })
})

describe('numbers and reports', () => {
  it('never counts an unknown number as zero', () => {
    const l = [post({ numbers: numbers({ likes: 3 }) }), post({ numbers: numbers({ likes: 0 }) }), post({})]
    expect([sum(l, 'likes'), sum(l, 'reach')]).toEqual([{ total: 3, known: 2 }, { total: 0, known: 0 }])
    const t = reportTable('post', { page: { posts: l, followers: [], sent: {} }, accounts: [], campaigns: [], posts: [], zone: 'UTC' }), likes = t.head.indexOf('Likes')
    expect(t.rows.map((r) => r[likes])).toEqual([3, 0, null])
  })
  it('writes a CSV that spreadsheets read as text, not as formulas', () => {
    expect([cell('=1+1'), cell(' @x'), cell('a "b", c'), cell(-4), cell(null)]).toEqual(["'=1+1", "' @x", '"a ""b"", c"', '-4', ''])
    expect(csv([['Post', 'Likes'], ['Line one\nline two', 5]])).toBe('\ufeffPost,Likes\r\n"Line one\nline two",5\r\n')
  })
  it('puts posts into days, and into weeks over a longer time', () => {
    const l = [post({}), post({}), post({ publishedAt: Date.UTC(2027, 2, 12, 23, 30) })], from = { year: 2027, month: 3, day: 9 }
    expect(perPeriod(l, from, 5, 'UTC').map((p) => p.n)).toEqual([0, 2, 0, 1, 0])
    // In Manila the last one falls on the next day.
    expect(perPeriod(l, from, 5, 'Asia/Manila').map((p) => p.n)).toEqual([0, 2, 0, 0, 1])
    expect(perPeriod(l, from, 60, 'UTC').map((p) => p.days)).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 4])
  })
  it('reports on accounts, also on one that is gone, and on campaigns', () => {
    const page: NumbersPage = { sent: {}, followers: [{ accountId: 'a1', days: [{ day: 1, followers: null }, { day: 2, followers: 10 }, { day: 3, followers: 14 }] }], posts: [post({ campaignId: 'c1', numbers: numbers({ likes: 2 }) }), post({ id: 't2', platform: 'x', accountId: null, accountName: 'Old', numbers: numbers({ likes: 9 }) })] }
    const o = { page, accounts: [account('a1', 'Bakery')], campaigns: [{ id: 'c1', name: 'Spring' }] as Campaign[], posts: [], zone: 'UTC' }, at = (t: { head: string[] }, m: string) => t.head.indexOf(m)
    const a = reportTable('account', o), c = reportTable('campaign', o)
    expect(a.rows.map((r) => [r[0], r[2], r[3], r[4], r[at(a, 'Likes')]])).toEqual([['Bakery', 10, 14, 1, 2], ['Old (disconnected)', null, null, 1, 9]])
    expect(c.rows.map((r) => [r[0], r[1], r[at(c, 'Likes')]])).toEqual([['Spring', 1, 2], ['Without a campaign', 1, 9]])
    for (const k of ['account', 'campaign', 'post', 'engagement'] as const) { const t = reportTable(k, o); for (const r of t.rows) expect(r).toHaveLength(t.head.length) }
  })
  it('knows every number by the same name', () => { expect((METRICS as Metric[]).every((m) => m in numbers({}))).toBe(true) })
  it('report columns have room for whole words and fill the page', () => {
    const w = columnWidths([['Account', 'Followers at start', 'Engagement', 'Views'], ['Corner Bakery on the market square', '321', '19', '–']], 10), letter = 10 * (96 / 72) * 0.62
    expect(w[0]).toBeGreaterThan(w[3]); expect(w[1]).toBeGreaterThanOrEqual(Math.floor(9 * letter + 24)); expect(w[2]).toBeGreaterThanOrEqual(Math.floor(10.55 * letter + 24))
    const total = (x: number[]) => x.reduce((a, b) => a + b, 0)
    expect(total(w)).toBeGreaterThan(1020); expect(total(w)).toBeLessThanOrEqual(1031)
    expect(total(columnWidths([Array.from({ length: 20 }, () => 'Engagement')], 10))).toBeLessThanOrEqual(1031)
  })
})

describe('drafts and templates', () => {
  it('sends only what changed', () => {
    const a = emptyDraft('UTC')
    expect(changes(a, a)).toEqual({})
    expect(changes(a, { ...a, text: 'Hi' })).toEqual({ text: 'Hi' })
  })
  it('has templates in all thirteen social collections', () => {
    expect(SOCIAL_COLLECTIONS.map((c) => c.name).filter((n) => n !== 'All')).toHaveLength(13)
    for (const c of SOCIAL_COLLECTIONS) { const l = searchTemplates({ ...EMPTY_QUERY, social: c.id }); expect(l.length, c.name).toBeGreaterThan(0); expect(l.every(c.has)).toBe(true) }
  })
})
