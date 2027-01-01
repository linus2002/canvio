import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createReadStream, createWriteStream, existsSync, mkdirSync, openAsBlob, statSync } from 'node:fs'
import { open, readdir, rename, rm, stat, truncate, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { HEAD } from './filetypes.mjs'
import { Refused } from './http.mjs'
import { uid } from './secrets.mjs'

/** A stream that remembers its error, so a full disk is an answer to one person and not a crash. */
const writer = (path, options) => {
  const out = createWriteStream(path, options)
  let broken
  out.on('error', (e) => { broken = e })
  return {
    out,
    async write(chunk) { if (broken) throw broken; if (!out.write(chunk)) await once(out, 'drain') },
    async end() { if (broken) throw broken; const shut = once(out, 'close'); out.end(); await shut; if (broken) throw broken },
    async stop() { if (out.closed) return; const shut = new Promise((ok) => out.once('close', ok)); out.destroy(); await shut },
  }
}
/** Reads a request without closing it when we stop early, so the reason still reaches the browser. */
const chunks = (stream) => (stream.iterator ? stream.iterator({ destroyOnReturn: false }) : stream)

/**
 * Bytes of shared files, named by their fingerprint, so the same file is stored once however often it
 * is shared. A cloud bucket can take this place by answering to the same names.
 */
export function diskFiles(dir) {
  const root = join(dir, 'files'), temp = join(root, 'incoming')
  mkdirSync(temp, { recursive: true })
  const at = (hash) => { if (!/^[0-9a-f]{64}$/.test(hash)) throw new Refused(400, 'This file is not valid.'); return join(root, hash.slice(0, 2), hash) }
  const partOf = (id) => { if (!/^[0-9a-f]{16}$/.test(id)) throw new Refused(400, 'This upload is not valid.'); return join(temp, `part-${id}`) }
  /** From where it arrived to where it stays. */
  async function settle(part, hash) {
    const to = at(hash)
    // Renewed, so the clean-up sees that someone just sent it again.
    if (existsSync(to)) { await utimes(to, new Date(), new Date()); await rm(part) }
    else { mkdirSync(join(root, hash.slice(0, 2)), { recursive: true }); await rename(part, to) }
  }
  return {
    /** The first bytes, to see what a file really is. */
    async head(hash) { const f = await open(at(hash)); try { const b = Buffer.alloc(HEAD), { bytesRead } = await f.read(b, 0, HEAD, 0); return b.subarray(0, bytesRead) } finally { await f.close() } },
    /** Adds a part to an upload. What arrived before a connection broke is taken off again, so parts are whole. */
    async append(id, stream, from, max) {
      const part = partOf(id), to = writer(part, { flags: from ? 'r+' : 'w', start: from })
      let n = 0
      try {
        for await (const chunk of chunks(stream)) {
          n += chunk.length
          if (n > max) throw new Refused(413, 'This part is larger than the file.', 'too-large')
          await to.write(chunk)
        }
        await to.end()
        return n
      } catch (e) {
        await to.stop()
        await truncate(part, from).catch(() => undefined)
        throw e
      }
    },
    async adopt(id) {
      const part = partOf(id), sum = createHash('sha256')
      let size = 0
      for await (const chunk of createReadStream(part)) { sum.update(chunk); size += chunk.length }
      const hash = sum.digest('hex')
      await settle(part, hash)
      return { hash, size }
    },
    drop: (id) => rm(partOf(id), { force: true }),
    all: async () => { const out = []; for (const d of await readdir(root)) if (d.length === 2) out.push(...(await readdir(join(root, d)))); return out },
    has: (hash) => existsSync(at(hash)),
    size: (hash) => statSync(at(hash)).size,
    read: (hash, part) => createReadStream(at(hash), part),
    /** The file as something that can be sent on, in whole or in parts, without reading it into memory first. */
    blob: (hash, type) => openAsBlob(at(hash), { type }),
    remove: (hash) => rm(at(hash), { force: true }),
    /** Deletes what is not in `keep`. Files that came in moments ago are left alone: their record may still be on its way. */
    async sweep(keep, grace = 10 * 60_000) {
      for (const d of await readdir(root)) for (const f of await readdir(join(root, d))) {
        // Parts of an upload are cleared with the upload itself, a day later.
        if (keep.has(f) || f.startsWith('part-') || Date.now() - (await stat(join(root, d, f))).mtimeMs < grace) continue
        await rm(join(root, d, f), { force: true })
      }
    },
    /** Goes to disk as it arrives, so large files never fill the memory. */
    async put(stream, max) {
      const part = join(temp, uid()), sum = createHash('sha256'), to = writer(part)
      let size = 0
      try {
        for await (const chunk of chunks(stream)) {
          size += chunk.length
          if (size > max) throw new Refused(413, `Files can be at most ${Math.round(max / 1024 / 1024)} MB.`, 'too-large')
          sum.update(chunk)
          await to.write(chunk)
        }
        await to.end()
        const hash = sum.digest('hex')
        await settle(part, hash)
        return { hash, size }
      } catch (e) {
        await to.stop()
        await rm(part, { force: true }).catch(() => undefined)
        throw e
      }
    },
  }
}
