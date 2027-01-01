import { STOCK, ccOf } from './licences.mjs'

/* Photo and video libraries that need a key of your own. Without one they are simply not offered. */

const web = (v) => (typeof v === 'string' && v.startsWith('https://') ? v : '')
const words = (v, or) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 140) : or)
/** Both ask for links that say where the visitor came from. */
const utm = (u) => (web(u) ? `${u}${u.includes('?') ? '&' : '?'}utm_source=design_editor&utm_medium=referral` : '')
const ORIENT = { unsplash: { landscape: 'landscape', portrait: 'portrait', square: 'squarish' }, pexels: { landscape: 'landscape', portrait: 'portrait', square: 'square' }, pixabay: { landscape: 'horizontal', portrait: 'vertical' } }
const COLOR = {
  unsplash: { red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue', purple: 'purple', pink: 'magenta', black: 'black', white: 'white' },
  pexels: { red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue', purple: 'violet', pink: 'pink', brown: 'brown', black: 'black', gray: 'gray', white: 'white' },
  pixabay: { red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue', purple: 'lilac', pink: 'pink', brown: 'brown', black: 'black', gray: 'gray', white: 'white' },
}
const query = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString()

/** Wide sides, in pixels, that a wish for a large picture stands for. */
const WIDE = { hd: 1280, large: 2400 }
/** `get` keeps answers for a day; `fresh` always asks. */
export function stock(env, get, fresh) {
  let pass
  /** Openverse gives out a pass for some hours in exchange for the id and secret. */
  async function openverse(url) {
    if (!pass || pass.until < Date.now()) {
      const r = await fresh('https://api.openverse.org/v1/auth_tokens/token/', { 'Content-Type': 'application/x-www-form-urlencoded' }, query({ grant_type: 'client_credentials', client_id: env.CANVIO_OPENVERSE_ID, client_secret: env.CANVIO_OPENVERSE_SECRET }))
      pass = { token: r.access_token, until: Date.now() + Math.max(60, (r.expires_in ?? 3600) - 120) * 1000 }
    }
    return get(url, { Authorization: `Bearer ${pass.token}` })
  }
  const all = {
    unsplash: env.CANVIO_UNSPLASH_KEY && {
      name: 'Unsplash', about: 'Photos', link: 'https://unsplash.com', sorts: ['new'], kinds: ['photo', 'background'], pictures: ['https://images.unsplash.com', 'https://plus.unsplash.com'], hosts: ['images.unsplash.com', 'plus.unsplash.com'], pause: 0,
      async search({ q, page, size, orientation, color, sort }) {
        const r = await get(`https://api.unsplash.com/search/photos?${query({ query: q, order_by: sort === 'new' ? 'latest' : undefined, page, per_page: Math.min(30, size), content_filter: 'high', orientation: ORIENT.unsplash[orientation], color: COLOR.unsplash[color] })}`, { Authorization: `Client-ID ${env.CANVIO_UNSPLASH_KEY}`, 'Accept-Version': 'v1' })
        return { total: r.total ?? 0, more: page < (r.total_pages ?? 0), items: (r.results ?? []).map((p) => ({
          id: String(p.id), name: words(p.alt_description ?? p.description, 'Photo'), author: words(p.user?.name, 'Unsplash'), authorUrl: utm(p.user?.links?.html), page: utm(p.links?.html), licence: STOCK.unsplash,
          width: p.width, height: p.height, color: p.color, tags: (p.tags ?? []).map((t) => t.title).filter(Boolean).slice(0, 12), thumb: web(p.urls?.small), preview: web(p.urls?.regular), file: web(p.urls?.regular), mime: 'image/jpeg', added: Date.parse(p.created_at) || undefined, used: web(p.links?.download_location),
        })) }
      },
      /** They ask to be told when a photo is put to use. It is a count and carries nothing about the person. */
      used: (url) => fresh(url, { Authorization: `Client-ID ${env.CANVIO_UNSPLASH_KEY}` }),
    },
    pexels: env.CANVIO_PEXELS_KEY && {
      name: 'Pexels', about: 'Photos and videos', link: 'https://www.pexels.com', sorts: [], kinds: ['photo', 'video', 'background'], pictures: ['https://images.pexels.com', 'https://videos.pexels.com'], hosts: ['images.pexels.com', 'videos.pexels.com'], pause: 0,
      async search({ kind, q, page, size, orientation, color, min }) {
        const film = kind === 'video'
        const r = await get(`https://api.pexels.com/${film ? 'videos' : 'v1'}/search?${query({ query: q, page, per_page: Math.min(80, size), orientation: ORIENT.pexels[orientation], size: min ? (film ? (min === 'large' ? 'large' : 'medium') : min === 'large' ? 'medium' : 'small') : undefined, color: film ? undefined : COLOR.pexels[color] })}`, { Authorization: env.CANVIO_PEXELS_KEY })
        const list = (film ? r.videos : r.photos) ?? []
        return { total: r.total_results ?? 0, more: !!r.next_page, items: list.map((p) => {
          const base = { id: String(p.id), page: web(p.url), licence: STOCK.pexels, width: p.width, height: p.height, tags: [] }
          if (!film) return { ...base, name: words(p.alt, 'Photo'), author: words(p.photographer, 'Pexels'), authorUrl: web(p.photographer_url), color: p.avg_color, thumb: web(p.src?.medium), preview: web(p.src?.large), file: web(p.src?.large2x ?? p.src?.large), mime: 'image/jpeg' }
          const files = (p.video_files ?? []).filter((f) => f.file_type === 'video/mp4' && web(f.link)).sort((a, b) => a.width * a.height - b.width * b.height)
          const good = files.filter((f) => Math.min(f.width, f.height) <= 1080).at(-1) ?? files[0]
          return { ...base, name: words(p.url?.match(/video\/([a-z0-9-]+?)-\d+\/?$/)?.[1]?.replace(/-/g, ' '), 'Video'), author: words(p.user?.name, 'Pexels'), authorUrl: web(p.user?.url), duration: p.duration, thumb: web(p.image), preview: web(files[0]?.link), file: web(good?.link), mime: 'video/mp4' }
        }).filter((p) => p.file && p.thumb) }
      },
    },
    pixabay: env.CANVIO_PIXABAY_KEY && {
      name: 'Pixabay', about: 'Photos, drawings and videos', link: 'https://pixabay.com', sorts: ['popular', 'new'], kinds: ['photo', 'illustration', 'graphic', 'video', 'background'], pictures: ['https://pixabay.com', 'https://cdn.pixabay.com'], hosts: ['pixabay.com', 'cdn.pixabay.com'], pause: 650,
      async search({ kind, q, page, size, orientation, color, sort, min }) {
        const film = kind === 'video', per = Math.min(100, size)
        const r = await get(`https://pixabay.com/api/${film ? 'videos/' : ''}?${query({ key: env.CANVIO_PIXABAY_KEY, q: q.slice(0, 100), page, per_page: per, safesearch: 'true', order: sort === 'new' ? 'latest' : 'popular', min_width: WIDE[min], video_type: film && /\b(motion|animated|animation|loop)\b/.test(q) ? 'animation' : undefined, image_type: film ? undefined : kind === 'graphic' ? 'vector' : kind === 'illustration' ? 'illustration' : 'photo', orientation: film ? undefined : ORIENT.pixabay[orientation], colors: film ? undefined : COLOR.pixabay[color] })}`)
        return { total: r.total ?? 0, more: page * per < (r.totalHits ?? 0), items: (r.hits ?? []).map((p) => {
          const tags = String(p.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean)
          const base = { id: String(p.id), name: words(tags.slice(0, 3).join(', '), film ? 'Video' : 'Photo'), author: words(p.user, 'Pixabay'), authorUrl: p.user_id ? `https://pixabay.com/users/${encodeURIComponent(p.user)}-${p.user_id}/` : '', page: web(p.pageURL), licence: STOCK.pixabay, tags }
          if (!film) return { ...base, width: p.imageWidth, height: p.imageHeight, thumb: web(p.webformatURL), preview: web(p.webformatURL), file: web(p.largeImageURL), mime: 'image/jpeg' }
          const v = p.videos ?? {}, good = v.medium?.url ? v.medium : v.small
          return { ...base, width: good?.width, height: good?.height, duration: p.duration, thumb: web(v.small?.thumbnail ?? v.tiny?.thumbnail), preview: web(v.tiny?.url), file: web(good?.url), mime: 'video/mp4' }
        }).filter((p) => p.file && p.thumb) }
      },
    },
    openverse: env.CANVIO_OPENVERSE_ID && env.CANVIO_OPENVERSE_SECRET && {
      name: 'Openverse', about: 'Openly licensed photos and sounds', link: 'https://openverse.org', sorts: ['new'], kinds: ['photo', 'audio', 'background'], hosts: ['live.staticflickr.com', 'cdn.freesound.org', 'upload.wikimedia.org', 'images.rawpixel.com', 'cdn.stocksnap.io'], pictures: ['https://api.openverse.org', 'https://cdn.freesound.org'], pause: 0,
      async search({ kind, q, page, size, orientation, min, sort, public: open }) {
        const sound = kind === 'audio', per = Math.min(20, size)
        const r = await openverse(`https://api.openverse.org/v1/${sound ? 'audio' : 'images'}/?${query({ q, page, page_size: per, license: open ? 'cc0,pdm' : 'cc0,pdm,by', mature: 'false', aspect_ratio: sound ? undefined : { landscape: 'wide', portrait: 'tall', square: 'square' }[orientation], size: !sound && min ? 'large' : undefined, extension: sound ? 'mp3' : 'jpg,png', unstable__sort_by: sort === 'new' ? 'indexed_on' : undefined })}`)
        return { total: r.result_count ?? 0, more: page < Math.min(r.page_count ?? 0, 12), items: (r.results ?? []).map((p) => {
          const licence = ccOf(p.license, p.license_version, web(p.license_url)), file = web(p.url)
          if (!licence || !file || !this.hosts.includes(new URL(file).hostname)) return null
          return { id: String(p.id), name: words(p.title, sound ? 'Sound' : 'Photo'), author: words(p.creator, 'Unknown'), authorUrl: web(p.creator_url), page: web(p.foreign_landing_url), licence, tags: (p.tags ?? []).map((t) => t.name).slice(0, 14), set: words(p.source, ''), added: Date.parse(p.indexed_on) || undefined, note: 'Found through Openverse, which cannot promise that the licence shown is right. Check the original page before publishing.',
            ...(sound ? { duration: p.duration ? p.duration / 1000 : undefined, thumb: '', preview: file, file, mime: 'audio/mpeg' } : { width: p.width, height: p.height, thumb: web(p.thumbnail), preview: web(p.thumbnail), file, mime: /\.png$/i.test(file) ? 'image/png' : 'image/jpeg' }) }
        }).filter(Boolean) }
      },
    },
  }
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v))
}
