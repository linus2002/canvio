/**
 * One line per thing that happened. In production each line is JSON, so any log service can read it.
 * Values that could open an account never get in: names that sound secret are blanked, and so is
 * anything in a message that looks like a key or a long token.
 */
const SECRET = /pass|token|secret|cookie|authorization|api.?key|session/i
const LOOKS_SECRET = /\b(?:Bearer\s+\S+|(?:sk|pk|key)-[\w-]{8,}|[\w-]{8,}\.[\w-]{40,}|[A-Za-z0-9_-]{43,})/g
export const clean = (v, depth = 0) => {
  if (typeof v === 'string') return v.replace(LOOKS_SECRET, '[hidden]').replace(/([?#])[^\s"')]+/g, '$1[hidden]').slice(0, 2000)
  if (v instanceof Error) return clean(v.stack ?? v.message, depth)
  if (!v || typeof v !== 'object') return typeof v === 'bigint' ? String(v) : v
  if (depth > 3) return '[deep]'
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => clean(x, depth + 1))
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET.test(k) ? '[hidden]' : clean(x, depth + 1)]))
}

const RANK = { debug: 0, info: 1, warn: 2, error: 3 }

/** `url` receives errors as JSON, for a monitoring service. It is told at most 30 times a minute. */
export function logger({ level = 'info', json = false, url = '', token = '', write = (line, l) => (l === 'error' ? console.error(line) : console.log(line)) } = {}) {
  let told = 0, since = 0
  const say = (l, event, facts = {}) => {
    if (RANK[l] < (RANK[level] ?? 1)) return
    const entry = { at: new Date().toISOString(), level: l, event, ...clean(facts) }
    write(json ? JSON.stringify(entry) : `[${l}] ${event}${Object.keys(facts).length ? ` ${JSON.stringify(clean(facts))}` : ''}`, l)
    if (!url || l !== 'error') return
    if (Date.now() - since > 60_000) { since = Date.now(); told = 0 }
    if (told++ >= 30) return
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(entry), signal: AbortSignal.timeout(5000) }).catch(() => undefined)
  }
  return { debug: (e, f) => say('debug', e, f), info: (e, f) => say('info', e, f), warn: (e, f) => say('warn', e, f), error: (e, f) => say('error', e, f) }
}
export const silent = { debug() {}, info() {}, warn() {}, error() {} }
