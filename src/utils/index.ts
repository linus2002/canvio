/** `randomUUID` needs a secure page. This also works on http addresses inside a local network. */
export const uid = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ')

export interface Debounced<A extends unknown[]> {
  (...args: A): void
  flush(): void
  cancel(): void
  pending(): boolean
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let last: A | undefined
  const run = () => {
    timer = undefined
    const args = last
    last = undefined
    if (args) fn(...args)
  }
  const d = ((...args: A) => {
    last = args
    clearTimeout(timer)
    timer = setTimeout(run, ms)
  }) as Debounced<A>
  d.flush = () => {
    if (timer !== undefined) {
      clearTimeout(timer)
      run()
    }
  }
  d.cancel = () => {
    clearTimeout(timer)
    timer = undefined
    last = undefined
  }
  d.pending = () => timer !== undefined
  return d
}

export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, (now - ts) / 1000)
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 172800) return 'Yesterday'
  if (s < 604800) return `${Math.floor(s / 86400)} days ago`
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec)
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`
}

export const safeFileName = (name: string): string =>
  name.replace(/[^\p{L}\p{N}\-_ ]/gu, '').trim().slice(0, 80) || 'Untitled design'

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error ?? new Error('Could not read the file'))
    r.readAsDataURL(blob)
  })

export const canvasToBlob = (c: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('The image is too large to export at this size'))), type, quality),
  )

export const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** Sliders, tick boxes and the like: they take single keys such as arrows, but hold no text to undo or copy. */
export const isControl = (t: EventTarget | null): boolean => t instanceof HTMLInputElement && /^(range|checkbox|radio|color)$/.test(t.type)

export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e))
