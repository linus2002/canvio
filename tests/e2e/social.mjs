import { BASE, check, until } from './helpers.mjs'
import { ask, person } from './people.mjs'

/* Helpers for the social media specs. The platforms are the stand-ins of tests/platforms.mjs. */

export const STAND_IN = process.env.E2E_PLATFORMS ?? 'http://127.0.0.1:5196'
/** Looks into the stand-ins, and changes how they behave. */
export const platform = async (set = {}) => (await fetch(`${STAND_IN}/test`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(set) })).json()
export const sent = async (text, on) => (await platform()).posts.filter((p) => JSON.stringify(p).includes(text) && (!on || p.platform === on))

/** Someone whose browser is stopped at the door if anything would go to a real platform. */
export async function maker(name, options) {
  const p = await person(name, options), out = []
  await p.ctx.route((u) => /(^|\.)(facebook|instagram|tiktok|linkedin|pinterest|google|youtube|x|twitter)\.com$/.test(u.hostname), (r) => { out.push(new URL(r.request().url()).host); return r.abort() })
  const was = p.problems
  p.problems = () => [...was(), ...out.map((h) => `a request went to ${h}`)]
  return p
}
/** Through the login of the platform and back. `all` picks every account the login gives access to. */
export async function connect(page, name, { all = false } = {}) {
  if (!page.url().includes('/social/accounts')) await page.goto(`${BASE}/social/accounts`)
  await page.getByRole('button', { name: `Connect ${name}`, exact: true }).click()
  await page.locator('#allow').click()
  if (all) {
    const d = page.getByRole('dialog', { name: 'Choose accounts' })
    await d.getByRole('checkbox').first().waitFor()
    for (const c of await d.getByRole('checkbox').all()) if (await c.isEnabled()) await c.check()
    await d.getByRole('button', { name: /^Connect/ }).click()
    await d.waitFor({ state: 'hidden' })
  }
  await page.locator(`[data-account="${name.toLowerCase()}"][data-status="ok"]`).waitFor()
}
export const choose = (page, platformName, account) => page.getByRole('group', { name: 'Accounts', exact: true }).getByRole('checkbox', { name: new RegExp(`${platformName}.*${account}|${account}.*${platformName}`, 'i') }).click()
/** The post the address names is on screen and saved. After "Duplicate" the address changes a moment before the form does. */
export const kept = (page) => page.waitForFunction(() => { const id = location.pathname.match(/\/social\/post\/([^/]+)/)?.[1], el = document.querySelector('[data-save="saved"]'); return !!id && el?.getAttribute('data-id') === id })
export const postId = (page) => page.url().match(/\/social\/post\/([^/?]+)/)?.[1]
export const write = async (page, text) => { await page.getByLabel('Text of the post').fill(text); await page.waitForURL(/\/social\/post\//); await kept(page) }
export const stored = async (page, id = postId(page)) => (await ask(page, 'GET', `/social/posts/${id}`)).body
export const reaches = (page, status, ms = 30000, id = postId(page)) => until(async () => (await stored(page, id)).status === status, `the post is ${status}`, ms)
export const say = async (page, text) => { const t = page.getByText(text).first(); await t.waitFor(); return t }
export const agree = (page, name) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
/** What a date field takes for a day some days away, as the person's own clock has it. */
export const dayFrom = (days) => { const d = new Date(Date.now() + days * 86_400_000), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
export const okay = (r, what) => check(r.status < 300, `${what}: ${r.status} ${JSON.stringify(r.body)}`)
