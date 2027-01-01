import { useEffect, useMemo, useRef, useState } from 'react'
import { Spinner } from '@/components/ui'
import { loadDesignFonts } from '@/services/fonts'
import type { EmailDoc } from '@/types'
import { cx } from '@/utils'
import { renderEmail, webFonts, type PicUse } from './html'
import { forPerson, samplePerson, type Person } from './merge'
import { showAll } from './pictures'

/** The app's own fonts, for the preview. In a mailbox they come from Google Fonts, or the stand-in is used. */
function fontRules(families: string[]): string {
  if (!families.length) return ''
  const out: string[] = []
  for (const sheet of document.styleSheets) {
    try { for (const r of sheet.cssRules) if (r instanceof CSSFontFaceRule && families.includes(r.style.getPropertyValue('font-family').replace(/["']/g, ''))) out.push(r.cssText.replace(/url\("?([^")]+)"?\)/g, (_, u: string) => `url("${new URL(u, sheet.href ?? location.href).href}")`)) } catch { /* A sheet from elsewhere cannot be read. */ }
  }
  return out.join('\n')
}

/** The finished email in a page of its own, so nothing of the app changes how it looks. Scripts do not run in it. */
export function MailFrame({ doc, width, person, label, className }: { doc: EmailDoc; width: number; person?: Person; label: string; className?: string }) {
  const [pics, setPics] = useState<{ at: (u: PicUse) => string } | null>(null), [height, setHeight] = useState(400)
  const ref = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    let live = true
    void Promise.all([showAll(doc), loadDesignFonts().catch(() => undefined)]).then(([at]) => live && setPics({ at }))
    return () => { live = false }
  }, [doc])
  const html = useMemo(() => pics && renderEmail(doc, { picture: pics.at, tag: forPerson(person ?? samplePerson(doc)) }).replace('</head>', `<base target="_blank"><style>${fontRules(webFonts(doc))}body{overflow-x:auto;overflow-y:hidden}</style></head>`), [doc, pics, person])
  const fit = () => { const b = ref.current?.contentDocument?.body; if (b) setHeight(Math.max(120, b.scrollHeight)) }
  useEffect(() => {
    const b = ref.current?.contentDocument?.body
    if (!b) return
    const ro = new ResizeObserver(fit)
    ro.observe(b)
    return () => ro.disconnect()
  })
  if (!html) return <div className="grid min-h-60 place-items-center"><Spinner label="Drawing the email" /></div>
  return <iframe ref={ref} title={label} srcDoc={html} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" onLoad={fit} style={{ width, height }} className={cx('block max-w-full border-0 bg-white', className)} />
}
