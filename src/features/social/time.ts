import { clock, moment, nextTime, type Repeat } from '../../../shared/social.mjs'
import { timeAgo } from '@/utils'

/* Times are kept as moments and shown in the time zone the person plans in, which need not be the one of this computer. */

const cache = new Map<string, Intl.DateTimeFormat>()
const format = (zone: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => {
  const key = zone + JSON.stringify(o)
  let f = cache.get(key)
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat(undefined, { timeZone: zone, ...o })))
  return f
}
export const showTime = (at: number, zone: string): string => format(zone, { hour: 'numeric', minute: '2-digit' }).format(at)
export const showDay = (at: number, zone: string): string => format(zone, { weekday: 'short', day: 'numeric', month: 'short' }).format(at)
export const showDate = (at: number, zone: string): string => format(zone, { day: 'numeric', month: 'short', year: 'numeric' }).format(at)
/** For narrow places: "11 AM" instead of "11:00 AM". Clocks with 24 hours keep their minutes. */
export const showShort = (at: number, zone: string): string => showTime(at, zone).replace(/:00(?=\s?[ap]\.?\s?m)/i, '')
export const showMoment = (at: number, zone: string): string => format(zone, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(at)
/** People know their zone by its city: "Asia/Manila" is shown as "Manila time". */
export const zoneName = (zone: string): string => (/^(UTC|GMT|Etc\/)/.test(zone) ? zone.replace('Etc/', '') : `${zone.split('/').at(-1)!.replaceAll('_', ' ')} time`)
/** For inside a sentence: "changed just now". */
export const ago = (at: number): string => { const s = timeAgo(at); return s.replace(/^(Just|Yesterday)/, (w) => w.toLowerCase()) }

const two = (n: number) => String(n).padStart(2, '0')
/** What date and time fields hold: 2027-03-04 and 09:30. */
export const toFields = (at: number, zone: string): { date: string; time: string } => { const c = clock(at, zone); return { date: `${c.year}-${two(c.month)}-${two(c.day)}`, time: `${two(c.hour)}:${two(c.minute)}` } }
export function fromFields(date: string, time: string, zone: string): number | null {
  const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date), t = /^(\d\d):(\d\d)/.exec(time)
  // While someone types a year, the field briefly holds years like 0002.
  return d && t && +d[1] > 1999 ? moment({ year: +d[1], month: +d[2], day: +d[3], hour: +t[1], minute: +t[2] }, zone) : null
}

/** A day on the calendar, apart from any time zone: 20270304. */
export interface Day { year: number; month: number; day: number }
export const dayKey = (d: Day): string => `${d.year}-${two(d.month)}-${two(d.day)}`
export const dayOf = (at: number, zone: string): Day => { const c = clock(at, zone); return { year: c.year, month: c.month, day: c.day } }
export const addDays = (d: Day, n: number): Day => { const x = new Date(Date.UTC(d.year, d.month - 1, d.day + n)); return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() } }
export const addMonths = (d: Day, n: number): Day => { const x = new Date(Date.UTC(d.year, d.month - 1 + n, 1)); return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: 1 } }
export const weekday = (d: Day): number => new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()
export const startOf = (d: Day, zone: string, hour = 0, minute = 0): number => moment({ ...d, hour, minute }, zone)
export const showCalendarDay = (d: Day, o: Intl.DateTimeFormatOptions): string => format('UTC', o).format(Date.UTC(d.year, d.month - 1, d.day))
export const firstWeekday = (): number => { try { const l = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }; return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1) % 7 } catch { return 1 } }
export const weekStart = (d: Day): Day => addDays(d, -((weekday(d) - firstWeekday() + 7) % 7))

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const dayName = (n: number): string => showCalendarDay({ year: 2023, month: 1, day: 1 + n }, { weekday: 'long' }) || DAYS[n]
const words = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`)
export function showRepeat(r: Repeat, zone: string): string {
  const unit = { day: 'day', week: 'week', month: 'month' }[r.every], every = r.interval > 1 ? `Every ${r.interval} ${unit}s` : `Every ${unit}`
  const on = r.every === 'week' && r.days?.length ? ` on ${words([...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(dayName))}` : r.every === 'month' && r.day ? ` on day ${r.day}` : ''
  return `${every}${on}${r.until ? `, until ${showDate(r.until, zone)}` : ''}`
}
let zones: string[] | undefined
export { browserZone } from './store'
export const allZones = (): string[] => (zones ??= ['UTC', ...((Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [])])
/** The next full hour, at least half an hour away. */
export const soonest = (now = Date.now()): number => Math.ceil((now + 30 * 60_000) / 3_600_000) * 3_600_000

/** Later times of a repeating post. They exist only once the one before has gone out, so they are shown faded. */
export function coming(p: { status: string; publishAt: number | null; zone: string; repeat: Repeat | null }, to: number): number[] {
  const out: number[] = []
  if (p.status !== 'scheduled' || !p.repeat || !p.publishAt) return out
  for (let at = nextTime(p.publishAt, p.zone, p.repeat); at && at < to && out.length < 62; at = nextTime(at, p.zone, p.repeat)) out.push(at)
  return out
}
