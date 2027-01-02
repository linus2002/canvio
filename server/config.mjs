/** Every setting the server reads, checked before it starts. `ENVIRONMENT.md` describes them. */
const KINDS = ['development', 'test', 'staging', 'production']
const isUrl = (v, secure) => { try { const u = new URL(v); return u.protocol === 'https:' || (!secure && u.protocol === 'http:') } catch { return false } }
const NUMBERS = { PORT: [1, 65535], CANVIO_QUOTA_GB: [0.01, 100_000], CANVIO_SIGNUPS_PER_HOUR: [1, 100_000], CANVIO_MARKET_FEE: [0, 90], CANVIO_MARKET_HOLD_DAYS: [0, 365], CANVIO_AI_DAILY: [1, 100_000], CANVIO_AI_TIMEOUT: [5, 600] }
const SOCIAL = [['CANVIO_META_APP_ID', 'CANVIO_META_APP_SECRET'], ['CANVIO_TIKTOK_CLIENT_KEY', 'CANVIO_TIKTOK_CLIENT_SECRET'], ['CANVIO_LINKEDIN_CLIENT_ID', 'CANVIO_LINKEDIN_CLIENT_SECRET'], ['CANVIO_PINTEREST_APP_ID', 'CANVIO_PINTEREST_APP_SECRET'], ['CANVIO_YOUTUBE_CLIENT_ID', 'CANVIO_YOUTUBE_CLIENT_SECRET'], ['CANVIO_X_CLIENT_ID', 'CANVIO_X_CLIENT_SECRET']]
const PAIRS = [...SOCIAL, ['CANVIO_GOOGLE_CLIENT_ID', 'CANVIO_GOOGLE_CLIENT_SECRET'], ['CANVIO_OIDC_CLIENT_ID', 'CANVIO_OIDC_CLIENT_SECRET', 'CANVIO_OIDC_ISSUER', 'CANVIO_OIDC_AUTHORIZE_URL', 'CANVIO_OIDC_TOKEN_URL']]
const URLS = ['CANVIO_PUBLIC_URL', 'CANVIO_MAIL_URL', 'CANVIO_AI_URL', 'CANVIO_LOG_URL', 'CANVIO_OIDC_AUTHORIZE_URL', 'CANVIO_OIDC_TOKEN_URL']

export function readConfig(env) {
  const errors = [], warnings = [], kind = env.CANVIO_ENV || 'development', online = kind === 'production' || kind === 'staging'
  if (!KINDS.includes(kind)) errors.push(`CANVIO_ENV must be one of ${KINDS.join(', ')}.`)
  for (const [k, [min, max]] of Object.entries(NUMBERS)) if (env[k] && !(Number(env[k]) >= min && Number(env[k]) <= max)) errors.push(`${k} must be a number from ${min} to ${max}.`)
  for (const k of URLS) if (env[k] && !isUrl(env[k], false)) errors.push(`${k} must be a full address that starts with http:// or https://.`)
  for (const p of PAIRS) { const set = p.filter((k) => env[k]); if (set.length && set.length < p.length) errors.push(`${p.filter((k) => !env[k]).join(', ')} is missing. ${p.join(', ')} belong together.`) }
  if (env.CANVIO_SECRET && env.CANVIO_SECRET.length < 32) errors.push('CANVIO_SECRET needs at least 32 characters.')
  // The browser gets every name that starts with VITE_, so a secret must never have one.
  for (const k of Object.keys(env)) if (/^VITE_.*(KEY|SECRET|TOKEN|PASSWORD)/.test(k) && env[k]) errors.push(`${k} would be sent to every browser. Remove VITE_ from its name.`)
  if (env.CANVIO_META_WEBHOOK_TOKEN && env.CANVIO_META_WEBHOOK_TOKEN.length < 16) errors.push('CANVIO_META_WEBHOOK_TOKEN needs at least 16 characters.')
  if (online) {
    if (env.CANVIO_SOCIAL_TEST_HOST) errors.push('CANVIO_SOCIAL_TEST_HOST is only for tests. With it, posts would go to a stand-in and not to the platforms.')
    if (!env.CANVIO_PUBLIC_URL) errors.push('CANVIO_PUBLIC_URL is needed, so links and sign-in lead to the right address.')
    else if (!isUrl(env.CANVIO_PUBLIC_URL, true)) errors.push('CANVIO_PUBLIC_URL must start with https://, or sign-in cookies could be read on the way.')
    if (!env.CANVIO_DATA_DIR) errors.push('CANVIO_DATA_DIR is needed. Choose a folder that is kept between releases and is backed up.')
    if (env.CANVIO_TRUST_PROXY !== '1') warnings.push('CANVIO_TRUST_PROXY is not 1. Behind a proxy, limits would then count everyone as one visitor.')
    if (!env.CANVIO_MAIL_URL) warnings.push('CANVIO_MAIL_URL is not set, so people cannot reset a password or confirm an address by themselves.')
    for (const k of ['CANVIO_AI_URL', 'CANVIO_MAIL_URL', 'CANVIO_LOG_URL']) if (env[k] && !isUrl(env[k], true)) warnings.push(`${k} does not use https://.`)
  }
  return { kind, online, errors, warnings, port: Number(env.PORT) || 4300, host: env.HOST || '127.0.0.1', log: { level: env.CANVIO_LOG_LEVEL || 'info', json: online, url: env.CANVIO_LOG_URL ?? '', token: env.CANVIO_LOG_TOKEN ?? '' } }
}
