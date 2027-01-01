import { Button, Modal } from '@/components/ui'
import { clearNotes, useNotes } from './files/open'

/** What changed when a file was opened, in plain words. */
export default function Notes({ id }: { id: string }) {
  const n = useNotes()
  if (n.id !== id) return null
  return (
    <Modal title="Opened, with some differences" width={480} onClose={clearNotes} footer={<Button variant="primary" onClick={clearNotes}>Got it</Button>}>
      <p className="text-[13px] text-soft">These parts of "{n.file}" are different in CANVIO. The file itself has not changed.</p>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-[13px]" data-testid="import-notes">{n.list.map((t) => <li key={t}>{t}</li>)}</ul>
    </Modal>
  )
}
