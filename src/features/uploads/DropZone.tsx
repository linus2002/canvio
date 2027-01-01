import { Upload } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import { uploadFiles, type UploadTarget } from '@/stores/uploads'
import type { Asset } from '@/types'
import { cx } from '@/utils'

export function UploadButton({ accept, extra, label = 'Upload files', onDone, className, variant = 'primary', size, multiple = true }: {
  accept: string; extra?: UploadTarget; label?: string; onDone?: (a: Asset[]) => void; className?: string; variant?: 'primary' | 'outline' | 'soft'; size?: 'sm' | 'md'; multiple?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={ref} type="file" hidden multiple={multiple} accept={accept} data-testid="upload-input" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void uploadFiles(f, extra).then((a) => a.length && onDone?.(a)) }} />
      <Button variant={variant} size={size} icon={Upload} className={className} onClick={() => ref.current?.click()}>{label}</Button>
    </>
  )
}

export function DropZone({ children, extra, className }: { children: ReactNode; extra?: UploadTarget; className?: string }) {
  const [over, setOver] = useState(false)
  return (
    <div
      className={cx('relative', className)}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); void uploadFiles(e.dataTransfer.files, extra) } }}
    >
      {children}
      {over && <div className="pointer-events-none absolute -inset-2 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-brand bg-brand-tint/95 font-medium text-brand-deep">Drop to upload</div>}
    </div>
  )
}
