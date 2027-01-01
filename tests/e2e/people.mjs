import { BASE, check, open, until } from './helpers.mjs'

/* People with their own account, each in a browser of their own. Nothing is shared between them but the server. */

export const stamp = Date.now().toString(36)
export const PASSWORD = 'correct horse battery'
export const facts = (name) => ({ name, username: `${name.toLowerCase().replace(/\W/g, '')}_${stamp}`, email: `${name.toLowerCase().replace(/\W/g, '')}-${stamp}@example.test` })

/** `form` signs up through the page. The others take the short way, so a spec only tests that once. */
export async function person(name, { form = false, ...options } = {}) {
  const s = await open(options), me = facts(name)
  // The browser itself notes every refused request in the console. What the app shows for them is checked in the steps.
  s.problems = () => s.errors.filter((e) => !/Failed to load resource|WebSocket connection|ERR_INTERNET_DISCONNECTED/.test(e))
  if (form) {
    await s.page.goto(`${BASE}/signin?new=1`)
    await s.page.getByLabel('Full name').fill(me.name)
    await s.page.getByLabel('Username').fill(me.username)
    await s.page.getByLabel('Email address').fill(me.email)
    await s.page.getByLabel('Password').fill(PASSWORD)
    await s.page.getByRole('button', { name: 'Create account' }).click()
  } else {
    await s.page.goto(BASE)
    await s.page.evaluate(async (b) => { const w = await window.__mod('/src/stores/workspace.ts'); await w.enter('/auth/register', b) }, { ...me, password: PASSWORD })
  }
  await s.page.getByRole('button', { name: 'Switch workspace' }).waitFor()
  return { ...s, ...me, close: () => s.browser.close() }
}
export const inTurn = async (list) => { for (const p of list) { const bad = p.problems(); check(!bad.length, `${p.name}'s console: ${[...new Set(bad)].join('\n    ')}`) } }
/** Asks the server directly, as this person, the way someone would who goes around the interface. */
export const ask = (page, method, path, body) => page.evaluate(async ([m, p, b]) => {
  const r = await fetch(`/api/workspace${p}`, { method: m, headers: { 'x-canvio': '1', 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined })
  return { status: r.status, body: await r.json().catch(() => null) }
}, [method, path, body])
export const editorState = (page) => page.evaluate(async () => {
  const { useEditor } = await window.__mod('/src/stores/editor.ts'), s = useEditor.getState()
  return { status: s.status, link: s.link, peers: s.peers, pages: s.pages.map((p) => p.objects.map((o) => ({ id: o.id, left: Math.round(o.left), top: Math.round(o.top), fill: o.fill, text: o.text }))) }
})
export const live = (page) => until(async () => (await editorState(page)).link === 'live', 'the shared project is open', 30000)
export const settled = (pages, what, extra = () => true, ms = 15000) => until(async () => {
  const all = await Promise.all(pages.map(editorState))
  return all.every((s) => s.status === 'saved' && JSON.stringify(s.pages) === JSON.stringify(all[0].pages)) && extra(all[0].pages)
}, what, ms)
export const bell = async (page) => { await page.getByRole('button', { name: /^Notifications/ }).first().click(); return page.locator('[data-popover]') }
