import { describe, expect, it } from 'vitest'
import { PLATFORMS, PLATFORM_IDS, clock, gives, hashtagsIn, mentionsIn, moment, nextTime, problems, weigh, whyNot, wordsFor } from '../../shared/social.mjs'

const pic = (extra = {}) => ({ mime: 'image/jpeg', size: 500_000, width: 1080, height: 1080, ...extra }), film = (extra = {}) => ({ mime: 'video/mp4', size: 5_000_000, width: 1080, height: 1920, duration: 20, ...extra })
const web = { publicMedia: true }, stops = (...a: Parameters<typeof problems>) => problems(...a).filter((x) => x.level === 'stop').map((x) => x.text).join(' | ')

describe('what platforms accept', () => {
  it('has a complete set of rules for each platform', () => {
    expect(PLATFORM_IDS).toHaveLength(7)
    for (const id of PLATFORM_IDS) for (const f of PLATFORMS[id].formats) { expect(f.best).toHaveLength(2); expect(f.images || f.video).toBeTruthy() }
  })
  it('counts text the way X does', () => {
    expect(weigh('x', 'hello')).toBe(5)
    expect(weigh('x', 'see https://example.com/a/very/long/address?with=things')).toBe(4 + 23)
    expect(weigh('x', '👨‍👩‍👧')).toBe(2)
    expect(weigh('x', '日本')).toBe(4)
    expect(stops('x', { text: 'a'.repeat(281) }, {})).toMatch(/1 characters too long/)
  })
  it('finds hashtags and mentions without being fooled by addresses', () => {
    expect(hashtagsIn('#one two#no #2026 https://x.y/#z #déjà_vu')).toEqual(['one', 'déjà_vu'])
    expect(mentionsIn('hi @sam.baker, mail me@home.org')).toEqual(['sam.baker'])
  })
  it('asks for what a platform cannot do without', () => {
    expect(stops('instagram', { text: 'x' }, { format: 'feed' }, web)).toMatch(/needs a picture or a video/)
    expect(stops('youtube', { media: [film()] }, { format: 'video', options: {} })).toMatch(/title.*made for children/)
    expect(stops('pinterest', { media: [pic()] }, { options: {} })).toMatch(/board/)
    expect(stops('facebook', {}, {})).toMatch(/Write something/)
  })
  it('checks sizes, shapes, lengths and types', () => {
    expect(stops('instagram', { media: [pic({ width: 2000, height: 800 })] }, { format: 'feed' }, web)).toMatch(/too wide/)
    expect(stops('instagram', { media: [pic({ mime: 'image/png' })] }, { format: 'feed' }, web)).toMatch(/PNG.*takes JPG/)
    expect(stops('instagram', { media: [film({ duration: 2 })] }, { format: 'reel' })).toMatch(/at least 3 seconds/)
    expect(stops('youtube', { media: [film({ width: 1920, height: 1080 })] }, { format: 'short', options: { title: 'a', madeForKids: false } })).toMatch(/too wide for a Short/)
    expect(stops('x', { media: [film(), pic()] }, {})).toMatch(/not both/)
    expect(stops('facebook', { media: Array(11).fill(pic()) }, {})).toMatch(/at most 10/)
    expect(stops('tiktok', { media: [film({ duration: 90 })] }, { format: 'video', options: { privacy: 'SELF_ONLY', agreed: true } }, { longest: 60 })).toMatch(/for this account/)
  })
  it('says that pictures for Instagram need a public address, while reels do not', () => {
    expect(stops('instagram', { media: [pic()] }, { format: 'feed' })).toMatch(/public https address/)
    expect(stops('instagram', { media: [film()] }, { format: 'reel' })).toBe('')
  })
  it('follows the rules of TikTok for its own form', () => {
    const post = { media: [film()] }
    expect(stops('tiktok', post, { format: 'video', options: {} })).toMatch(/who can see.*declaration/)
    expect(stops('tiktok', post, { format: 'video', options: { privacy: 'SELF_ONLY', agreed: true, commercial: true, branded: true } })).toMatch(/cannot be private/)
    expect(stops('tiktok', post, { format: 'video', options: { privacy: 'SELF_ONLY', agreed: true } })).toBe('')
  })
  it('puts the link where each platform can use it', () => {
    const p = { text: 'Read this', link: 'https://example.com' }
    expect(wordsFor('x', p, {})).toBe('Read this\n\nhttps://example.com')
    expect(wordsFor('facebook', p, {})).toBe('Read this')
    expect(wordsFor('facebook', { ...p, media: [pic()] }, {})).toContain('https://example.com')
    expect(wordsFor('instagram', p, { text: 'Own words' })).toBe('Own words')
  })
  it('knows which numbers exist and says why others do not', () => {
    expect(gives('youtube', 'channel', 'views')).toBe(true)
    expect(gives('linkedin', 'person', 'likes')).toBe(false)
    expect(whyNot('linkedin', 'person', 'likes')).toMatch(/personal profiles/)
    expect(whyNot('youtube', 'channel', 'reach')).toMatch(/YouTube does not give/)
  })
})

describe('times', () => {
  const tz = 'America/New_York', at = (y: number, m: number, d: number, h = 9, mi = 0) => moment({ year: y, month: m, day: d, hour: h, minute: mi }, tz), shows = (t: number | null) => { const c = clock(t!, tz); return `${c.month}/${c.day} ${c.hour}:${String(c.minute).padStart(2, '0')}` }
  it('keeps the time of day when the clocks change', () => {
    expect(shows(nextTime(at(2027, 3, 13), tz, { every: 'day', interval: 1 }))).toBe('3/14 9:00')
    expect(shows(nextTime(at(2027, 11, 6), tz, { every: 'day', interval: 1 }))).toBe('11/7 9:00')
    expect(nextTime(at(2027, 3, 13), tz, { every: 'day', interval: 1 })! - at(2027, 3, 13)).toBe(23 * 3_600_000)
  })
  it('moves a time that does not exist to the next one that does', () => { expect(shows(at(2027, 3, 14, 2, 30))).toBe('3/14 3:30') })
  it('repeats on chosen days and at the end of short months', () => {
    const w = { every: 'week' as const, interval: 1, days: [1, 5] }
    expect(shows(nextTime(at(2027, 1, 4), tz, w))).toBe('1/8 9:00')
    expect(shows(nextTime(at(2027, 1, 8), tz, w))).toBe('1/11 9:00')
    const m = { every: 'month' as const, interval: 1, day: 31 }, feb = nextTime(at(2027, 1, 31), tz, m)
    expect(shows(feb)).toBe('2/28 9:00')
    expect(shows(nextTime(feb!, tz, m))).toBe('3/31 9:00')
  })
  it('stops after the last date', () => { expect(nextTime(at(2027, 1, 4), tz, { every: 'day', interval: 1, until: at(2027, 1, 4, 23) })).toBeNull() })
})
