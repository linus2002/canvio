import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { useState } from 'react'
import { useUi } from '@/stores/ui'
import { cx } from '@/utils'
import { Button, Modal } from '.'

function PromptDialog() {
  const p = useUi((s) => s.prompt)!
  const [value, setValue] = useState(p.value)
  const submit = () => value.trim() && p.resolve(value.trim())
  return (
    <Modal
      title={p.title} width={420} onClose={() => p.resolve(null)}
      footer={<>
        <Button onClick={() => p.resolve(null)}>Cancel</Button>
        <Button variant="primary" disabled={!value.trim()} onClick={submit}>{p.confirmLabel}</Button>
      </>}
    >
      <label className="block text-sm">
        <span className="mb-1.5 block text-soft">{p.label}</span>
        <input autoFocus className="field" value={value} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </label>
    </Modal>
  )
}

/** Toasts, confirmations and text prompts, mounted once at the root. */
export function Overlays() {
  const { toasts, dismiss, confirm, prompt } = useUi()
  return (
    <>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[80] flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-md animate-in items-center gap-3 rounded-xl bg-shade py-2.5 pl-4 pr-2 text-sm text-white shadow-pop">
            {t.tone !== 'info' && (t.tone === 'error' ? <CircleAlert size={18} className="shrink-0 text-rose" /> : <CircleCheck size={18} className="shrink-0 text-[#dcb8ff]" />)}
            <span className="min-w-0 break-words">{t.text}</span>
            {t.action && (
              <button type="button" className="rounded-md px-2 py-1 font-medium text-[#f0c4ff] hover:bg-white/10" onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</button>
            )}
            <button type="button" aria-label="Dismiss" className="grid size-7 shrink-0 place-items-center rounded-md hover:bg-white/10" onClick={() => dismiss(t.id)}><X size={15} /></button>
          </div>
        ))}
      </div>
      {confirm && (
        <Modal
          title={confirm.title} width={420} onClose={() => confirm.resolve(false)}
          footer={<>
            <Button onClick={() => confirm.resolve(false)}>Cancel</Button>
            <Button variant={confirm.danger ? 'danger' : 'primary'} onClick={() => confirm.resolve(true)}>{confirm.confirmLabel}</Button>
          </>}
        >
          <p className={cx('text-sm text-soft')}>{confirm.body}</p>
        </Modal>
      )}
      {prompt && <PromptDialog />}
    </>
  )
}
