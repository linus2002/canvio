import type { EmailDoc, EmailField } from '@/types'

/* Fields such as {{first_name}} or {{first_name|there}}, and what each sending service calls them. */

export const TAG = /\{\{\s*([a-z][a-z0-9_]{0,39})\s*(?:\|\s*([^{}|]{0,80}?)\s*)?\}\}/gi
export const ANY_TAG = /\{\{[^{}]*\}\}?|\{\{/g

export const BASIC: EmailField[] = [
  { key: 'first_name', label: 'First name', fallback: 'there', sample: 'Maria' },
  { key: 'last_name', label: 'Last name', fallback: '', sample: 'Santos' },
  { key: 'full_name', label: 'Full name', fallback: 'friend', sample: 'Maria Santos' },
  { key: 'email', label: 'Email address', fallback: '', sample: 'maria@example.com' },
  { key: 'company', label: 'Company', fallback: 'your company', sample: 'Blue Door Studio' },
  { key: 'job_title', label: 'Job title', fallback: '', sample: 'Marketing lead' },
]
/** Links that only the sending service can fill in. */
export const SYSTEM = [
  { key: 'unsubscribe_link', label: 'Unsubscribe link' }, { key: 'preferences_link', label: 'Link to email preferences' }, { key: 'view_online_link', label: 'Link to the email in a browser' },
] as const
export const isSystem = (k: string): boolean => SYSTEM.some((s) => s.key === k.toLowerCase())
export const fieldKey = (label: string): string => label.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 40)

export type Service = 'mailchimp' | 'brevo' | 'sendgrid'
export const SERVICES: Record<Service, { name: string; note: string }> = {
  mailchimp: { name: 'Mailchimp', note: 'Company, job title and your own fields need audience fields with the same tags in Mailchimp.' },
  brevo: { name: 'Brevo', note: 'Your own fields need contact attributes with the same names in Brevo.' },
  sendgrid: { name: 'SendGrid', note: 'The names become the data you send along with a dynamic template. The unsubscribe link is the one for Marketing Campaigns.' },
}
const LINKS: Record<Service, Record<string, string | null>> = {
  mailchimp: { unsubscribe_link: '*|UNSUB|*', preferences_link: '*|UPDATE_PROFILE|*', view_online_link: '*|ARCHIVE|*' },
  brevo: { unsubscribe_link: '{{ unsubscribe }}', preferences_link: '{{ update_profile }}', view_online_link: '{{ mirror }}' },
  // SendGrid does not document a link to the online version, so the link is left out there.
  sendgrid: { unsubscribe_link: '{{{unsubscribe}}}', preferences_link: '{{{unsubscribe_preferences}}}', view_online_link: null },
}
const CHIMP: Record<string, string> = { first_name: 'FNAME', last_name: 'LNAME', email: 'EMAIL', company: 'COMPANY', job_title: 'JOBTITLE' }
const BREVO: Record<string, string> = { first_name: 'FIRSTNAME', last_name: 'LASTNAME' }
/** Mailchimp takes ten characters. */
export const serviceField = (to: Service, key: string): string => (to === 'mailchimp' ? CHIMP[key] ?? key.toUpperCase().slice(0, 10) : to === 'brevo' ? BREVO[key] ?? key.toUpperCase() : key)
const quoted = (v: string) => v.replace(/["\\<>&]/g, '')

export type Where = 'text' | 'subject' | 'link'
/** What belongs in the place of a field. `raw` is a service's own code and goes in as it is; a value of a person is always escaped. */
export type Put = string | { raw: string } | null
/** Null leaves the link around it out. */
export type Tagger = (key: string, fallback: string, where: Where) => Put
const raw = (v: string | null): Put => (v === null ? null : { raw: v })

const fallbackOf = (doc: Pick<EmailDoc, 'fields'>, key: string, own: string | undefined): string => own ?? doc.fields.find((f) => f.key === key)?.fallback ?? ''

export function forService(to: Service): Tagger {
  const one = (key: string, fallback: string, where: Where): string => {
    const name = serviceField(to, key), fb = where === 'link' ? '' : quoted(fallback) // Quotes would end the address of a link.
    // Conditions do not work in Mailchimp subject lines.
    if (to === 'mailchimp') return fb && where === 'text' ? `*|IF:${name}|**|${name}|**|ELSE:|*${fb}*|END:IF|*` : `*|${name}|*`
    if (to === 'brevo') return fb ? `{{ contact.${name} | default : "${fb}" }}` : `{{ contact.${name} }}`
    return fb ? `{{insert ${name} "default=${fb}"}}` : `{{${name}}}`
  }
  return (key, fallback, where) => {
    if (isSystem(key)) return raw(LINKS[to][key])
    if (key !== 'full_name' || to === 'sendgrid') return raw(one(key, fallback, where))
    // These keep first and last names apart.
    return raw(to === 'mailchimp' && fallback && where === 'text' ? `*|IF:FNAME|**|FNAME|* *|LNAME|**|ELSE:|*${quoted(fallback)}*|END:IF|*` : `${one('first_name', fallback, where)} ${one('last_name', '', where)}`)
  }
}
/** Leaves the fields as they are, for any other service. */
export const asWritten: Tagger = (key, fallback, where) => raw(fallback && where !== 'link' && !isSystem(key) ? `{{${key}|${quoted(fallback)}}}` : `{{${key}}}`)

export type Person = Record<string, string>
/** First, last and full names fill each other in. */
export function complete(p: Person): Person {
  const q: Person = { ...p }, [a, ...b] = (q.full_name ?? '').trim().split(/\s+/)
  if (!q.first_name?.trim() && a) q.first_name = a
  if (!q.last_name?.trim() && b.length) q.last_name = b.join(' ')
  if (!q.full_name?.trim()) q.full_name = [q.first_name, q.last_name].map((x) => x?.trim()).filter(Boolean).join(' ')
  return q
}
/** Links that only a service can fill stay as they are. */
export function forPerson(p: Person): Tagger {
  const q = complete(p)
  return (key, fallback, where) => { if (isSystem(key)) return raw(`{{${key}}}`); const v = q[key]?.trim() || fallback; return where === 'link' ? encodeURIComponent(v) : v }
}
export const samplePerson = (doc: Pick<EmailDoc, 'fields'>): Person => Object.fromEntries(doc.fields.map((f) => [f.key, f.sample]))

/** Plain text with every field replaced. `escape` is used on the words around the fields and on values. */
export function fill(doc: Pick<EmailDoc, 'fields'>, text: string, tag: Tagger, where: Where, escape: (v: string) => string = (v) => v): string {
  let out = '', from = 0
  for (const m of text.matchAll(TAG)) {
    const key = m[1].toLowerCase(), v = tag(key, fallbackOf(doc, key, m[2]), where) ?? ''
    out += escape(text.slice(from, m.index)) + (typeof v === 'string' ? escape(v) : v.raw)
    from = m.index + m[0].length
  }
  return out + escape(text.slice(from))
}
/** An address with its fields filled in. Null when the service has nothing for it. */
export function fillLink(doc: Pick<EmailDoc, 'fields'>, href: string, tag: Tagger): string | null {
  const whole = /^\{\{\s*([a-z][a-z0-9_]*)\s*\}\}$/i.exec(href.trim())?.[1].toLowerCase()
  if (whole) { const v = tag(whole, fallbackOf(doc, whole, undefined), 'subject'); return v && typeof v === 'object' ? v.raw : cleanHref(v) || null }
  return fill(doc, href, tag, 'link')
}
/** Every field a piece of text asks for. */
export const tagsIn = (text: string): string[] => [...text.matchAll(TAG)].map((m) => m[1].toLowerCase())
/** Braces that look like a field but are not one, such as {{first name}}. */
export const brokenTags = (text: string): string[] => [...text.matchAll(ANY_TAG)].map((m) => m[0]).filter((t) => !new RegExp(`^${TAG.source}$`, 'i').test(t))

const SCHEME = /^(https?:\/\/|mailto:|tel:)/i
/** Addresses an email may open. Anything else, such as a script, comes back empty. */
export function cleanHref(v: unknown): string {
  const t = typeof v === 'string' ? v.trim().slice(0, 2000) : ''
  // Spaces and control characters inside a scheme are an old trick to hide a script.
  // oxlint-disable-next-line no-control-regex
  if (!t || /[\u0000-\u001f<>"\\]/.test(t)) return ''
  if (SCHEME.test(t) || /^\{\{\s*[a-z][a-z0-9_]*\s*\}\}$/i.test(t)) return t
  if (/^[^\s@/:]+@[^\s@/:]+\.[a-z]{2,}$/i.test(t)) return `mailto:${t}`
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#:]\S*)?$/i.test(t) ? `https://${t}` : ''
}
