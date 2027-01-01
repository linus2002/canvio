import { useEffect, useRef, useState } from 'react'
import { Spinner } from '@/components/ui'
import type { DocumentDoc } from '@/types'
import { sheetOf } from './geometry'
import { renderDocument } from './render'

/** All pages below each other, to read and copy from but not to edit. */
export default function DocumentViewer({ document: doc, width }: { document: DocumentDoc; width: number }) {
  const host = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  const [failed, setFailed] = useState(false)
  const sheet = sheetOf(doc.settings)
  const scale = Math.min(1.25, width / sheet.width)
  useEffect(() => {
    const el = host.current!
    const ctrl = new AbortController()
    setFailed(false)
    renderDocument(doc, el, { between: 'transparent', signal: ctrl.signal }).then((r) => {
      if (ctrl.signal.aborted) return
      setHeight(r.host.offsetHeight)
      for (const a of el.querySelectorAll('a')) { a.target = '_blank'; a.rel = 'noopener noreferrer' }
    }, () => { if (!ctrl.signal.aborted) setFailed(true) })
    return () => { ctrl.abort(); el.replaceChildren() }
  }, [doc])
  return (
    <div className="mx-auto" style={{ width: sheet.width * scale, height: height ? height * scale : undefined }}>
      {!height && !failed && <div className="grid h-60 place-items-center"><Spinner label="Opening document" /></div>}
      {failed && <p className="p-10 text-center text-sm text-soft">This document could not be shown. Reload the page to try again.</p>}
      <div ref={host} role="document" style={{ width: sheet.width, transform: `scale(${scale})`, transformOrigin: '0 0', visibility: height ? 'visible' : 'hidden', position: height ? 'static' : 'absolute' }} />
    </div>
  )
}
