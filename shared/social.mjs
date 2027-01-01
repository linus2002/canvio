/* What each social platform accepts. The composer shows these rules and the server applies them again before anything is sent. */

const MB = 1024 * 1024, PIC = ['image/jpeg', 'image/png'], GIF = [...PIC, 'image/gif'], FILM = ['video/mp4']

/** `ratio` is width divided by height. `needs` is what a post cannot do without. `best` is the size to design for. */
export const PLATFORMS = {
  facebook: {
    name: 'Facebook', account: 'Facebook Page', connector: 'meta', color: '#166FE5', text: 63206, mentions: false,
    formats: [{ id: 'post', name: 'Post', best: [1200, 630], images: { max: 10, bytes: 10 * MB, types: GIF }, video: { bytes: 500 * MB, seconds: [1, 14400], types: FILM } }],
    about: 'Pages only. Personal profiles and groups cannot be posted to by any app.',
  },
  instagram: {
    name: 'Instagram', account: 'Professional account', connector: 'meta', color: '#C13584', text: 2200, hashtags: 30, mentionLimit: 20, mentions: true, plainLinks: true,
    formats: [
      { id: 'feed', name: 'Feed post', needs: 'media', best: [1080, 1350], ratio: [0.8, 1.91], images: { max: 10, bytes: 8 * MB, types: ['image/jpeg'], public: true }, video: { bytes: 300 * MB, seconds: [3, 60], types: FILM, public: true, onlyAmong: true }, mix: true },
      { id: 'story', name: 'Story', needs: 'media', best: [1080, 1920], ratio: [0.5, 0.65], soft: true, noText: true, images: { max: 1, bytes: 8 * MB, types: ['image/jpeg'], public: true }, video: { bytes: 100 * MB, seconds: [3, 60], types: FILM } },
      { id: 'reel', name: 'Reel', needs: 'video', best: [1080, 1920], ratio: [0.5, 0.65], soft: true, video: { bytes: 300 * MB, seconds: [3, 900], types: FILM } },
    ],
    about: 'Business and creator accounts that are linked to a Facebook Page. Personal accounts cannot be posted to by any app.',
  },
  tiktok: {
    name: 'TikTok', account: 'TikTok account', connector: 'tiktok', color: '#111111', text: 2200, mentions: true, plainLinks: true,
    formats: [
      { id: 'video', name: 'Video', needs: 'video', best: [1080, 1920], ratio: [0.5, 0.65], soft: true, video: { bytes: 500 * MB, seconds: [3, 600], types: FILM, edge: [360, 4096] } },
      { id: 'photo', name: 'Photos', needs: 'image', text: 4000, title: 90, best: [1080, 1920], images: { max: 35, bytes: 20 * MB, types: ['image/jpeg'], public: true } },
    ],
    about: 'TikTok keeps posts private until it has reviewed the app that sends them.',
  },
  linkedin: {
    name: 'LinkedIn', account: 'Profile or company page', connector: 'linkedin', color: '#0A66C2', text: 3000, mentions: false,
    formats: [{ id: 'post', name: 'Post', best: [1200, 1200], images: { max: 20, bytes: 10 * MB, types: GIF }, video: { bytes: 500 * MB, seconds: [3, 1800], types: FILM } }],
    about: 'Profiles work at once. Company pages need LinkedIn to approve the app first.',
  },
  pinterest: {
    name: 'Pinterest', account: 'Pinterest account', connector: 'pinterest', color: '#BD081C', text: 800, title: 100, board: true, mentions: false,
    formats: [{ id: 'pin', name: 'Pin', needs: 'media', best: [1000, 1500], images: { max: 5, bytes: 10 * MB, types: PIC }, video: { bytes: 500 * MB, seconds: [4, 900], types: FILM } }],
    about: 'Until Pinterest gives the app standard access, only you can see its pins.',
  },
  youtube: {
    name: 'YouTube', account: 'YouTube channel', connector: 'youtube', color: '#E00000', text: 5000, title: 100, needsTitle: true, mentions: false,
    formats: [
      { id: 'video', name: 'Video', needs: 'video', best: [1920, 1080], video: { bytes: 500 * MB, seconds: [1, 43200], types: FILM } },
      { id: 'short', name: 'Short', needs: 'video', best: [1080, 1920], ratio: [0.4, 1.001], video: { bytes: 500 * MB, seconds: [1, 180], types: FILM } },
    ],
    about: 'Videos only. A new app can send about 100 videos a day.',
  },
  x: {
    name: 'X', account: 'X account', connector: 'x', color: '#0F1419', text: 280, mentions: true,
    formats: [{ id: 'post', name: 'Post', best: [1600, 900], images: { max: 4, bytes: 5 * MB, types: GIF }, video: { bytes: 500 * MB, seconds: [0.5, 1200], types: FILM } }],
    about: 'X charges the owner of the app for each post and each look at the numbers.',
  },
}
export const PLATFORM_IDS = Object.keys(PLATFORMS)
export const formatOf = (platform, id) => { const f = PLATFORMS[platform].formats; return f.find((x) => x.id === id) ?? f[0] }

/** Numbers a platform gives, per post and per account. What is not listed is shown as not available, with the reason in `WHY`. */
export const METRICS = ['impressions', 'views', 'reach', 'engagement', 'likes', 'comments', 'shares', 'saves', 'clicks']
export const METRIC_NAMES = { impressions: 'Impressions', views: 'Views', reach: 'Reach', engagement: 'Engagement', likes: 'Likes', comments: 'Comments', shares: 'Shares', saves: 'Saves', clicks: 'Clicks', followers: 'Followers' }
export const GIVES = {
  facebook: ['views', 'reach', 'engagement', 'likes', 'comments', 'shares', 'clicks', 'followers'],
  instagram: ['views', 'reach', 'engagement', 'likes', 'comments', 'shares', 'saves', 'followers'],
  tiktok: ['views', 'engagement', 'likes', 'comments', 'shares', 'followers'],
  linkedin: ['impressions', 'reach', 'engagement', 'likes', 'comments', 'shares', 'clicks', 'followers'],
  pinterest: ['impressions', 'engagement', 'likes', 'comments', 'saves', 'clicks', 'followers'],
  youtube: ['views', 'engagement', 'likes', 'comments', 'followers'],
  x: ['impressions', 'engagement', 'likes', 'comments', 'shares', 'saves', 'followers'],
}
const WHY = {
  facebook: { impressions: 'Facebook counts views instead of impressions.' }, instagram: { impressions: 'Instagram counts views instead of impressions.' },
  linkedin: { '*': 'LinkedIn gives apps no numbers for posts on personal profiles.' },
}
export const gives = (platform, kind, metric) => !(platform === 'linkedin' && kind === 'person') && GIVES[platform].includes(metric)
export const whyNot = (platform, kind, metric) => (platform === 'linkedin' && kind === 'person' ? WHY.linkedin['*'] : (WHY[platform]?.[metric] ?? `${PLATFORMS[platform].name} does not give apps this number.`))

const URL_RE = /https?:\/\/[^\s]+/gi
export const hashtagsIn = (s) => [...s.matchAll(/(?:^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]*[\p{L}_][\p{L}\p{N}_]*)/gu)].map((m) => m[1])
export const mentionsIn = (s) => [...s.matchAll(/(?:^|[^\p{L}\p{N}_@./])@([A-Za-z0-9_.]{2,30})/gu)].map((m) => m[1])
/** X counts a link as 23, and emoji and Asian letters as two. */
export function weigh(platform, s) {
  if (platform !== 'x') return [...s].length
  let n = 0
  const rest = s.replace(URL_RE, () => { n += 23; return '' })
  const parts = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(rest)].map((x) => x.segment) : [...rest]
  for (const g of parts) {
    if (/\p{Extended_Pictographic}/u.test(g)) { n += 2; continue }
    for (const ch of g) { const c = ch.codePointAt(0); n += c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037) ? 1 : 2 }
  }
  return n
}

/** The words that go out: the platform's own text if there is one, with the link where a platform has no place of its own for it. */
export function wordsFor(platform, post, target) {
  const base = (target.text ?? post.text ?? '').trim(), link = (post.link ?? '').trim()
  if (!link || base.includes(link)) return base
  const ownPlace = platform === 'pinterest' || ((platform === 'facebook' || platform === 'linkedin') && !(post.media ?? []).length)
  if (ownPlace || PLATFORMS[platform].plainLinks) return base
  return base ? `${base}\n\n${link}` : link
}

const size = (b) => `${Math.round(b / MB)} MB`
const time = (s) => (s < 120 ? `${Math.round(s)} seconds` : `${Math.round(s / 60)} minutes`)
const isVideo = (m) => m.mime.startsWith('video/')
const KIND = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/gif': 'GIF', 'image/webp': 'WebP', 'video/mp4': 'MP4', 'video/webm': 'WebM' }

/**
 * Everything that stops a post from going out ('stop') and what is worth knowing first ('note').
 * `server.publicMedia` says whether platforms can fetch files from this server.
 */
export function problems(platform, post, target, server = {}) {
  const p = PLATFORMS[platform], f = formatOf(platform, target.format), o = target.options ?? {}, media = post.media ?? [], out = []
  const stop = (text) => out.push({ level: 'stop', text }), note = (text) => out.push({ level: 'note', text })
  const words = wordsFor(platform, post, target), pics = media.filter((m) => !isVideo(m)), films = media.filter(isVideo)

  const most = f.text ?? p.text, n = weigh(platform, words)
  if (n > most) stop(`The text is ${n - most} characters too long. ${p.name} allows ${most.toLocaleString('en-US')}.`)
  if (p.hashtags && hashtagsIn(words).length > p.hashtags) stop(`${p.name} allows ${p.hashtags} hashtags. This has ${hashtagsIn(words).length}.`)
  if (p.mentionLimit && mentionsIn(words).length > p.mentionLimit) stop(`${p.name} allows ${p.mentionLimit} mentions.`)
  if (f.noText && words) note(`A ${f.name.toLowerCase()} has no caption, so the text is left out.`)
  if (!p.mentions && mentionsIn(words).length) note(`${p.name} shows names with @ as plain text when an app posts them.`)
  if (post.link && p.plainLinks) note(`${p.name} has no clickable links in posts, so the link is left out.`)
  if (platform === 'youtube' && /[<>]/.test(words + (o.title ?? ''))) stop('YouTube does not allow < or > in the title or description.')

  const titleMax = f.title ?? p.title
  if (titleMax && (o.title ?? '').length > titleMax) stop(`The title can have at most ${titleMax} characters.`)
  if (p.needsTitle && !(o.title ?? '').trim()) stop('Give the video a title.')
  if (p.board && !o.boardId) stop('Choose a board.')
  if (platform === 'youtube' && typeof o.madeForKids !== 'boolean') stop('Say whether the video is made for children. YouTube asks for this.')
  if (platform === 'tiktok') {
    if (!o.privacy) stop('Choose who can see this post.')
    if (o.branded && o.privacy === 'SELF_ONLY') stop('Branded content cannot be private on TikTok.')
    if (o.commercial && !o.ownBrand && !o.branded) stop('Say whether the post promotes yourself, someone else, or both.')
    if (!o.agreed) stop('Confirm the declaration TikTok asks for.')
  }

  if (!media.length && !words) stop('Write something or add a picture or video.')
  if (f.needs === 'media' && !media.length) stop(`${p.name} needs a picture or a video.`)
  if (f.needs === 'video' && !films.length) stop(`A ${f.name.toLowerCase()} needs a video.`)
  if (f.needs === 'video' && pics.length) stop(`A ${f.name.toLowerCase()} is one video, without pictures.`)
  if (f.needs === 'image' && (!pics.length || films.length)) stop('This format takes pictures only.')
  if (films.length > 1 && !f.mix) stop(`${p.name} takes one video for each post.`)
  if (films.length && pics.length && !f.mix && f.needs !== 'video' && f.needs !== 'image') stop(`${p.name} takes pictures or a video, not both.`)
  if (f.images && media.length > f.images.max && !(films.length && !f.mix)) stop(`${p.name} takes at most ${f.images.max} ${f.images.max === 1 ? 'file' : f.mix ? 'files' : 'pictures'} here. This has ${media.length}.`)
  if (f.video?.onlyAmong && media.length === 1 && films.length) stop('A single video goes out as a reel. Choose the format Reel.')

  let far = false
  media.forEach((m, i) => {
    const r = isVideo(m) ? f.video : f.images, which = media.length > 1 ? `File ${i + 1}` : isVideo(m) ? 'The video' : 'The picture'
    if (!r) return
    if (!r.types.includes(m.mime)) return stop(`${which} is a ${KIND[m.mime] ?? 'file'}. ${p.name} takes ${r.types.map((t) => KIND[t]).join(' or ')}.`)
    if (m.size > r.bytes) stop(`${which} is ${size(m.size)}. ${p.name} allows ${size(r.bytes)}.`)
    if (r.seconds && m.duration != null) {
      const top = platform === 'tiktok' && server.longest ? Math.min(r.seconds[1], server.longest) : r.seconds[1]
      if (m.duration < r.seconds[0] - 0.05) stop(`${which} is ${m.duration.toFixed(1)} seconds long. ${p.name} needs at least ${time(r.seconds[0])}.`)
      if (m.duration > top + 0.5) stop(`${which} is ${time(m.duration)} long. ${p.name} allows ${time(top)}${top !== r.seconds[1] ? ' for this account' : ''}.`)
    }
    if (r.edge && m.width && (Math.min(m.width, m.height) < r.edge[0] || Math.max(m.width, m.height) > r.edge[1])) stop(`${which} is ${m.width} × ${m.height}. ${p.name} allows ${r.edge[0]} to ${r.edge[1]} pixels a side.`)
    if (f.ratio && m.width && m.height) {
      const a = m.width / m.height
      if (a < f.ratio[0] - 0.005 || a > f.ratio[1] + 0.005) {
        if (f.soft) { if (!far) note(`${which} is not upright, so ${p.name} adds borders or crops it. ${f.best[0]} × ${f.best[1]} fits best.`); far = true }
        else stop(`${which} is ${a > f.ratio[1] ? 'too wide' : 'too tall'} for ${f.name === 'Short' ? 'a Short' : p.name}. ${f.best[0]} × ${f.best[1]} fits.`)
      }
    }
  })
  if (!server.publicMedia && media.some((m) => (isVideo(m) ? f.video : f.images)?.public)) stop(`${p.name} fetches these files from the web, so CANVIO has to run on a public https address first.`)
  if (platform === 'pinterest' && post.link && post.link.length > 2048) stop('The link is too long for Pinterest.')
  if (platform === 'x' && films[0]?.duration > 140) note('Videos longer than 2:20 need a paid X account.')
  if (platform === 'x' && /https?:\/\//.test(words)) note('X charges the owner of the app more for posts with a link.')
  if (platform === 'youtube' && f.id === 'video' && films[0]?.width && films[0].width <= films[0].height && films[0].duration <= 180) note('YouTube shows upright videos of up to 3 minutes as Shorts.')
  return out
}

/* Dates in someone's own time zone */

const parts = (tz) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
export const isZone = (tz) => { try { parts(tz); return typeof tz === 'string' && !!tz } catch { return false } }
/** What a clock in this time zone shows. */
export function clock(at, tz) {
  const v = Object.fromEntries(parts(tz).formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]))
  return { year: v.year, month: v.month, day: v.day, hour: v.hour, minute: v.minute, second: v.second }
}
const asUtc = (c) => Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second ?? 0)
/** The moment a clock in this time zone shows this. A time that a change to summer time skips becomes the time right after. */
export function moment(c, tz) {
  const want = asUtc(c)
  const off = (t) => asUtc(clock(t, tz)) - Math.floor(t / 1000) * 1000
  const one = want - off(want), two = want - off(one)
  return asUtc(clock(two, tz)) === want ? two : Math.max(one, two)
}

export const EVERY = ['day', 'week', 'month']
/** The next time of a repeating post, at the same time of day, or null after the last one. */
export function nextTime(at, tz, repeat) {
  if (!repeat || !EVERY.includes(repeat.every)) return null
  const step = Math.max(1, Math.floor(repeat.interval) || 1), c = clock(at, tz)
  let next
  if (repeat.every === 'week' && repeat.days?.length) {
    const today = new Date(Date.UTC(c.year, c.month - 1, c.day)), dow = today.getUTCDay(), days = [...new Set(repeat.days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    const later = days.find((d) => (d + 6) % 7 > (dow + 6) % 7)
    const jump = later !== undefined ? ((later + 6) % 7) - ((dow + 6) % 7) : step * 7 - ((dow + 6) % 7) + ((days[0] + 6) % 7)
    next = moment({ ...c, day: c.day + jump }, tz)
  } else if (repeat.every === 'month') {
    const day = repeat.day ?? c.day, month = c.month + step, last = new Date(Date.UTC(c.year, month, 0)).getUTCDate()
    next = moment({ ...c, month, day: Math.min(day, last) }, tz)
  } else next = moment({ ...c, day: c.day + step * (repeat.every === 'week' ? 7 : 1) }, tz)
  return repeat.until && next > repeat.until ? null : next
}
