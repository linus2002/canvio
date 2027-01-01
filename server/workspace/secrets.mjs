import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const uid = () => randomBytes(8).toString('hex')
export const sha = (v) => createHash('sha256').update(v).digest('hex')
export const randomToken = () => randomBytes(32).toString('base64url')

/** Kept next to the database, never in it, so a copy of the database alone opens nothing. */
export function serverSecret(dir, given) {
  if (given) return given
  if (!dir) return randomToken()
  const file = join(dir, 'secret')
  if (!existsSync(file)) writeFileSync(file, randomToken(), { mode: 0o600 })
  return readFileSync(file, 'utf8').trim()
}

/** Links carry their id and a signature. The signature is worked out again when needed, so it is never stored. */
export function signer(secret) {
  const mac = (kind, id) => createHmac('sha256', secret).update(`${kind}:${id}`).digest('base64url')
  return {
    make: (kind, id) => `${id}.${mac(kind, id)}`,
    read(kind, token) {
      const [id, sig, more] = String(token ?? '').split('.')
      if (!id || !sig || more !== undefined || id.length > 40) return null
      const want = Buffer.from(mac(kind, id)), got = Buffer.from(sig)
      return want.length === got.length && timingSafeEqual(want, got) ? id : null
    },
  }
}

/**
 * Locks away what must be read again later, such as the keys to someone's social accounts (AES-256-GCM).
 * `owner` is the record it belongs to: moved to another record, it no longer opens.
 */
export function vault(secret) {
  const key = Buffer.from(hkdfSync('sha256', secret, 'canvio', 'stored keys', 32))
  return {
    lock(value, owner) {
      const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(owner))
      return Buffer.concat([Buffer.from([1]), iv, c.update(JSON.stringify(value), 'utf8'), c.final(), c.getAuthTag()])
    },
    /** Null when it was locked with another secret, or was changed. */
    open(raw, owner) {
      try {
        const b = Buffer.from(raw)
        if (b[0] !== 1) return null
        const d = createDecipheriv('aes-256-gcm', key, b.subarray(1, 13)).setAAD(Buffer.from(owner)).setAuthTag(b.subarray(-16))
        return JSON.parse(Buffer.concat([d.update(b.subarray(13, -16)), d.final()]).toString('utf8'))
      } catch { return null }
    },
  }
}

const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const derive = (password, salt, o = COST) => new Promise((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, o, (e, k) => (e ? no(e) : ok(k))))
export async function hashPassword(password) {
  const salt = randomBytes(16)
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`
}
const NOBODY = `scrypt$${COST.N}$8$1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`
/** Takes as long for an unknown account as for a real one, so it does not give away which addresses exist. */
export async function checkPassword(password, stored) {
  const [, N, r, p, salt, key] = (stored ?? NOBODY).split('$')
  const got = await derive(password, Buffer.from(salt, 'base64'), { ...COST, N: Number(N), r: Number(r), p: Number(p) })
  return timingSafeEqual(got, Buffer.from(key, 'base64')) && !!stored
}
