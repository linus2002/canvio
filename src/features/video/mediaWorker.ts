import { errorMessage } from '@/utils'
import type { Job, JobReply } from './mediaJobs'
import { reverse } from './reverse'

const scope = self as unknown as { postMessage: (m: JobReply) => void; onmessage: ((e: MessageEvent<Job>) => void) | null }

scope.onmessage = async ({ data }) => {
  const tell = (fraction: number, label: string) => scope.postMessage({ type: 'progress', fraction, label })
  // Cancelling ends the whole worker, so nothing here has to listen for it.
  const signal = new AbortController().signal
  try { scope.postMessage({ type: 'done', blob: await reverse(data, tell, signal) }) } catch (e) { scope.postMessage({ type: 'error', message: errorMessage(e) }) }
}
