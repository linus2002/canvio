import { Modal } from '@/components/ui'
import { SHORTCUTS } from '@/editor/canvas/useShortcuts'

export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" width={640} onClose={onClose}>
      <dl className="grid gap-x-8 sm:grid-cols-2">{SHORTCUTS.map(([a, k]) => <div key={a} className="flex items-center justify-between gap-4 border-b border-line py-2 text-[13px]"><dt>{a}</dt><dd className="shrink-0 rounded-md bg-ground px-2 py-0.5 text-xs">{k}</dd></div>)}</dl>
      <p className="mt-3 text-[13px] text-soft">On a Mac, use Command in place of Ctrl.</p>
    </Modal>
  )
}
