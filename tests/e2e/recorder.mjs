import { BASE } from './helpers.mjs'

/* For the recording tests. Chrome shares a real tab through its own screen sharing. The camera and the microphone are made
   here. Both flash white and beep at the same moment, at every full second of the computer's clock, so what was recorded
   apart can be compared. The whole screen is never recorded: only the tab with this title can be chosen. */
/** Muted tabs record silence. Without an output the tab can still be heard by the recorder, and not by you. */
export const options = { args: ['--auto-select-tab-capture-source-by-title=Clapperboard', '--disable-audio-output'], without: ['--mute-audio'] }

/* Every beep is set just before its second, because the clock of the sound and the clock of the computer slowly part. */
const BEAT = `(hue, ctx, out, paint) => {
  const part = () => Date.now() / 1000 - ctx.currentTime
  let next = Math.ceil(Date.now() / 1000) + 1, began = 0
  setTimeout(() => { began = part() }, 1000)
  const plan = () => {
    for (; next < Date.now() / 1000 + 2.5; next++) { const o = ctx.createOscillator(), g = ctx.createGain(), at = next - part(); if (at <= ctx.currentTime) continue; o.frequency.value = 880; g.gain.value = 0.4; o.connect(g).connect(out); o.start(at); o.stop(at + 0.2) }
    window.__parted = Math.round((part() - began) * 1000)
  }
  plan(); setInterval(plan, 500)
  setInterval(() => paint(Date.now() % 1000 < 200 ? '#ffffff' : hue), 10)
}`
const CLAPPER = `<title>Clapperboard</title><body style="margin:0;height:100vh;background:#3377cc"><script>
  const ctx = new AudioContext(); (${BEAT})('#3377cc', ctx, ctx.destination, (c) => { document.body.style.background = c })
</script>`

/** Opens the tab that gets recorded, and puts a made-up camera and microphone in every page after it. */
export async function prepare(ctx, page) {
  const clapper = await ctx.newPage()
  // Not the app itself, which would put its own title back.
  await clapper.goto(`${BASE}/robots.txt`)
  await clapper.setContent(CLAPPER)
  await ctx.addInitScript(`(() => {
    window.__streams = []
    const m = navigator.mediaDevices
    if (!m) return
    const keep = (s) => { window.__streams.push(s); return s }, share = m.getDisplayMedia?.bind(m)
    if (share) m.getDisplayMedia = async (o) => keep(await share(o))
    m.getUserMedia = async (o) => {
      const s = new MediaStream(), ctx = new AudioContext(), to = ctx.createMediaStreamDestination(), c = document.createElement('canvas')
      c.width = 640; c.height = 480
      const g = c.getContext('2d'), paint = (h) => { g.fillStyle = h; g.fillRect(0, 0, 640, 480) }
      paint('#cc3377')
      if (o.video) s.addTrack(c.captureStream(30).getVideoTracks()[0])
      if (o.audio) s.addTrack(to.stream.getAudioTracks()[0]);
      (${BEAT})('#cc3377', ctx, to, paint)
      return keep(s)
    }
  })()`)
  await page.bringToFront()
  return clapper
}
export const openRecorder = async (p, layout) => { await p.goto(`${BASE}/record?layout=${layout}`); await p.getByRole('button', { name: 'Start recording' }).waitFor() }
export const noCountdown = (p) => p.evaluate(async () => { const { useSession } = await __mod('/src/features/recording/session.ts'); useSession.setState({ countdown: false }) })

export const session = (page) => page.evaluate(async () => { const { useSession } = await __mod('/src/features/recording/session.ts'); const { phase, seconds, bytes, note, look, made, error, left } = useSession.getState(); return { phase, seconds, bytes, note, look, made, error, left } })
export const stored = (page) => page.evaluate(async () => {
  const { local, files } = await __mod('/src/services/storage.ts'), designs = await local.list('designs'), assets = await local.list('assets'), settings = await local.list('settings')
  return {
    designs: designs.filter((d) => d.categoryId === 'recording').map((d) => ({ id: d.id, title: d.title, kind: d.kind, trashed: !!d.trashedAt, cover: d.thumbnail?.size ?? 0, media: d.media })),
    assets: assets.filter((a) => a.tags?.includes('recording')).map(({ id, name, type, mime, duration, width, height, size, folderId }) => ({ id, name, type, mime, duration, width, height, size, folderId })),
    drafts: settings.filter((d) => d.id.startsWith('recording:')).length, pieces: [...(await files.sizes()).keys()].filter((k) => k.startsWith('rec-')).length,
  }
})
export const content = (page, id) => page.evaluate(async (id) => { const { loadContent } = await __mod('/src/stores/library.ts'); return (await loadContent(id)).video }, id)
/** How many of the streams this page opened are still going. */
export const going = (page) => page.evaluate(() => window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length)

/** Reads a stored file with the browser's own player and decoder: when the picture flashes, and when it beeps. */
export const claps = (page, id) => page.evaluate(async (id) => {
  const { local, files } = await __mod('/src/services/storage.ts'), blob = await files.get((await local.get('assets', id)).fileRef), v = document.createElement('video')
  v.muted = true; v.src = URL.createObjectURL(blob)
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('the recording does not play')) })
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 8
  const flashes = []; let was = true
  await new Promise((ok) => {
    const see = (_, m) => { g.drawImage(v, 0, 0, 8, 8); const white = g.getImageData(4, 4, 1, 1).data[1] > 190; if (white && !was) flashes.push(m.mediaTime); was = white; v.requestVideoFrameCallback(see) }
    v.requestVideoFrameCallback(see); v.onended = ok; void v.play()
  })
  const a = (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer())).getChannelData(0), beeps = []
  let quiet = 0
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]) > 0.05) { if (quiet > 12000) beeps.push(i / 48000); quiet = 0 } else quiet++
  return { duration: v.duration, flashes, beeps }
}, id)
