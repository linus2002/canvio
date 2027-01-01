import { CircleAlert, CircleCheck, Cloud as CloudIcon, CloudOff, RefreshCw } from 'lucide-react'
import { useEffect } from 'react'
import { Button, Spinner } from '@/components/ui'
import { checkCloud, connectCloud, disconnectCloud, syncNow, useCloud } from '@/stores/cloud'
import { useLibrary } from '@/stores/library'
import { askConfirm } from '@/stores/ui'
import { formatBytes, timeAgo } from '@/utils'

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex justify-between gap-4 border-b border-line py-2.5 text-[13px]"><dt className="text-soft">{label}</dt><dd className="text-right font-medium">{children}</dd></div>
const Code = ({ children }: { children: string }) => <code className="rounded bg-ground px-1.5 py-0.5 text-[13px]">{children}</code>

export function Cloud() {
  const { phase, status, linked, progress, message, waiting, last, tooLarge } = useCloud()
  const { designs, assets } = useLibrary()
  useEffect(() => { void checkCloud() }, [])
  if (!status) return phase === 'error' ? <div className="py-10 text-center"><p className="mb-3 text-sm text-soft">{message}</p><Button onClick={() => void checkCloud()}>Check again</Button></div> : <div className="py-10"><Spinner label="Looking for a cloud library" /></div>

  const connect = async () => {
    const files = assets.filter((a) => !a.trashedAt).length
    if (await askConfirm({ title: 'Keep a copy in Sanity?', body: `${designs.length} projects and ${files} files go to ${status.project}, dataset ${status.dataset}, and new changes follow by themselves. Projects can only be read with your token. Uploaded files get a long secret address, and anyone who has that address can open the file.`, confirmLabel: 'Connect and copy' })) await connectCloud()
  }
  if (!status.configured) return (
    <div className="max-w-2xl">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><CloudOff size={20} className="text-soft" />No cloud library yet</h2>
      <p className="mt-1.5 text-sm text-soft">Your work is stored in this browser only. Connect a Sanity project to keep a copy of your projects, templates, pictures, slides and other files, and to open them on another computer.</p>
      <ol className="mt-5 list-decimal space-y-3 pl-5 text-sm marker:text-soft">
        <li>Create a project at <a href="https://www.sanity.io/manage" target="_blank" rel="noopener" className="text-brand-deep underline">sanity.io/manage</a>, and note its project ID and dataset name.</li>
        <li>In that project, open API, then Tokens, and add a token that may write.</li>
        <li>In CANVIO's folder, copy <Code>.env.example</Code> to <Code>.env.local</Code> and fill in <Code>SANITY_PROJECT_ID</Code>, <Code>SANITY_DATASET</Code> and <Code>SANITY_TOKEN</Code>. The token stays in that file and never reaches the browser.</li>
        <li>Start CANVIO again, then come back to this page.</li>
      </ol>
      <Button className="mt-6" icon={RefreshCw} onClick={() => void checkCloud()}>Check again</Button>
    </div>
  )
  const busy = phase === 'syncing' || phase === 'checking'
  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-0.5">{phase === 'error' || !status.ok ? <CircleAlert size={22} className="text-danger" /> : linked ? <CircleCheck size={22} className="text-brand" /> : <CloudIcon size={22} className="text-brand" />}</span>
        <div className="min-w-0 flex-1"><h2 className="text-lg font-semibold">{!status.ok ? 'Sanity needs attention' : linked ? 'Connected to Sanity' : 'Sanity is ready to connect'}</h2>
          <p role="status" className="text-sm text-soft">{message || (phase === 'syncing' ? progress || 'Comparing' : linked ? (waiting ? `${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting to go up` : last ? 'Everything here has a copy in the cloud' : 'Not compared yet since CANVIO opened') : 'Nothing is sent until you connect.')}</p></div>
        {linked ? <Button icon={RefreshCw} disabled={busy} onClick={() => void checkCloud().then((s) => { if (s?.ok) void syncNow() })}>Sync now</Button> : <Button variant="primary" disabled={!status.ok || busy} onClick={() => void connect()}>Connect</Button>}
      </div>
      <dl className="mt-6">
        <Fact label="Sanity project">{status.project}</Fact><Fact label="Dataset">{status.dataset}</Fact>
        {status.ok && <><Fact label="Records in the cloud">{status.records}</Fact><Fact label="Files in the cloud">{status.files}, {formatBytes(status.bytes ?? 0)}</Fact></>}
        {linked && <Fact label="Last synced">{last ? timeAgo(last) : 'Not yet'}</Fact>}
      </dl>
      {tooLarge.length > 0 && <p role="alert" className="mt-4 rounded-lg bg-ground p-3 text-[13px]">Too large for the cloud copy, and kept in this browser only: {tooLarge.join(', ')}. Splitting the project into smaller ones helps.</p>}
      {linked && <div className="mt-6"><Button size="sm" onClick={() => void disconnectCloud()}>Disconnect</Button><p className="mt-2 text-[13px] text-soft">Stops copying. Nothing is deleted, here or in Sanity.</p></div>}
      <p className="mt-6 text-[13px] text-soft">Comments, activity and upload history stay in this browser. A project that is open waits for changes from other computers until you close it. If it was changed in both places, both versions are kept.</p>
    </div>
  )
}
