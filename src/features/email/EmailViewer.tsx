import { useMemo } from 'react'
import { loadDesignFonts } from '@/services/fonts'
import type { EmailDoc } from '@/types'
import { fill, forPerson, samplePerson } from './merge'
import { MailFrame } from './MailFrame'
import { cleanEmail } from './model'

void loadDesignFonts().catch(() => undefined)

/** An email to look at, filled in with the sample person. */
export default function EmailViewer({ email, width }: { email: EmailDoc; width: number }) {
  const doc = useMemo(() => cleanEmail(email), [email]), tag = forPerson(samplePerson(doc))
  return (
    <div className="w-full shrink-0" style={{ maxWidth: Math.min(width, doc.style.width + 80) }}>
      <dl className="mb-3 rounded-xl bg-white px-4 py-3 text-[13px] shadow-sm">
        <div className="flex gap-2"><dt className="shrink-0 text-soft">Subject</dt><dd className="min-w-0 font-medium">{fill(doc, doc.subject, tag, 'subject') || 'No subject yet'}</dd></div>
        {doc.preview && <div className="mt-1 flex gap-2"><dt className="shrink-0 text-soft">Preview</dt><dd className="min-w-0">{fill(doc, doc.preview, tag, 'subject')}</dd></div>}
      </dl>
      <MailFrame doc={doc} width={Math.min(width, doc.style.width + 80)} label="Email" className="w-full rounded-xl shadow-sm" />
    </div>
  )
}
