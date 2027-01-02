import { errorMessage } from '@/utils'
import type { Job, JobReply } from './mediaJobs'
import { findOut } from './able'
import { convert } from './convert'
import { lighten } from './lighten'
import { measure } from './mixer'
import { reverse } from './reverse'

const scope = self as unknown as { postMessage: (m: JobReply) => void; onmessage: ((e: MessageEvent<Job>) => void) | null }

scope.onmessage = async ({ data }) => {
  const tell = (fraction: number, label: string) => scope.postMessage({ type: 'progress', fraction, label })
  // Cancelling ends the whole worker, so nothing here has to listen for it.
  const signal = new AbortController().signal
  const work = async (): Promise<unknown> => {
    if (data.kind === 'reverse') return reverse(data, tell, signal)
    if (data.kind === 'convert') return convert(data, tell)
    if (data.kind === 'able') return findOut(data)
    if (data.kind === 'lighten') return lighten(data, tell)
    const mb = await import('mediabunny'), input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(data.file) })
    try { return await measure(input) } finally { input.dispose() }
  }
  try { scope.postMessage({ type: 'done', result: await work() }) } catch (e) { scope.postMessage({ type: 'error', message: errorMessage(e) }) }
}
