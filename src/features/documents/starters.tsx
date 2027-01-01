import { useEffect } from 'react'
import type { NavigateFunction } from 'react-router'
import type { Starter } from '@/features/studios/studios'
import { loadDesignFonts } from '@/services/fonts'
import { createDesign, emptyDocument } from '@/stores/library'
import type { DocumentDoc } from '@/types'
import { cardSize, sheetOf } from './geometry'
import { SAMPLES, type Sample } from './samples'
import { DOC_CSS } from './styles'

const documentOf = (s: Sample): DocumentDoc => ({ content: s.html, settings: { ...emptyDocument().settings, ...s.settings } })

/** Page one, drawn small by the browser itself. The text comes from this folder, so it needs no checking. */
function Preview({ sample }: { sample: Sample }) {
  useEffect(() => void loadDesignFonts().catch(() => undefined), [])
  const page = sheetOf(documentOf(sample).settings)
  const k = Math.min(184 / page.height, 200 / page.width)
  return (
    <div aria-hidden inert className="overflow-hidden bg-white shadow-sm ring-1 ring-ink/8" style={{ width: page.width * k, height: page.height * k }}>
      <style href="canvio-document" precedence="low">{DOC_CSS}</style>
      <div className="overflow-hidden" style={{ width: page.width, height: page.height - page.bottom, paddingTop: page.top, paddingLeft: page.left, transform: `scale(${k})`, transformOrigin: '0 0' }}>
        <div className="doc" style={{ width: page.textWidth }} dangerouslySetInnerHTML={{ __html: sample.html.split('<div data-page-break')[0].replaceAll('<p></p>', '<p><br></p>') }} />
      </div>
    </div>
  )
}

export const STARTERS: Starter[] = SAMPLES.map((sample) => ({
  id: sample.id, name: sample.name, group: sample.group,
  start: async (go: NavigateFunction) => {
    const document = documentOf(sample)
    const d = await createDesign({ title: sample.name, categoryId: 'writer', ...cardSize(document.settings), kind: 'document', document, extra: { templateId: sample.id } })
    if (d) void go(`/document/${d.id}`)
  },
  Preview: () => <Preview sample={sample} />,
}))
