import { useEffect } from 'react'
import { create } from 'zustand'
import { loadImageElement } from '@/services/assets'
import { api } from '@/services/workspace/api'
import { useWorkspace } from '@/stores/workspace'
import { blobToDataUrl, canvasToBlob } from '@/utils'

export type TextTask = 'write' | 'rewrite' | 'shorten' | 'outline'
/**
 * What a generative service can offer. The editor only knows this interface. Which service answers,
 * and with which key, is settled on the server, in `server/workspace/ai.mjs`.
 */
export interface AiProvider {
  generateText(request: { task: TextTask; prompt: string }, signal?: AbortSignal): Promise<string>
  generateImage(request: { prompt: string; width: number; height: number }, signal?: AbortSignal): Promise<Blob>
  removeBackground(image: Blob, signal?: AbortSignal): Promise<Blob>
  /** What is said in a WAV file, with times in seconds. */
  transcribe(audio: Blob, signal?: AbortSignal): Promise<{ start: number; end: number; text: string }[]>
}

/** Large photos are made smaller first, so the request stays within what services accept. */
async function sendable(image: Blob): Promise<string> {
  if (/^image\/(png|jpeg|webp)$/.test(image.type) && image.size < 10 * 1024 * 1024) return blobToDataUrl(image)
  const url = URL.createObjectURL(image)
  try {
    const img = await loadImageElement(url), k = Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k)
    c.height = Math.round(img.naturalHeight * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await blobToDataUrl(await canvasToBlob(c, 'image/webp', 0.92))
  } finally { URL.revokeObjectURL(url) }
}

async function ask<T>(task: 'text' | 'image' | 'cutout' | 'captions', body: object, signal?: AbortSignal): Promise<T> {
  try { return await api<T>('POST', `/ai/${task}`, body, { signal }) } finally { void refreshAi() }
}
const picture = async (r: Promise<{ image: string }>) => {
  const [head, data] = (await r).image.split(',')
  return new Blob([Uint8Array.from(atob(data.replace(/\s/g, '')), (c) => c.charCodeAt(0))], { type: /image\/\w+/.exec(head)![0] })
}
const server: AiProvider = {
  generateText: async (b, signal) => (await ask<{ text: string }>('text', b, signal)).text,
  generateImage: (b, signal) => picture(ask('image', b, signal)),
  transcribe: async (audio, signal) => (await ask<{ cues: { start: number; end: number; text: string }[] }>('captions', { audio: await blobToDataUrl(audio) }, signal)).cues,
  removeBackground: async (image, signal) => picture(ask('cutout', { image: await sendable(image) }, signal)),
}

export interface AiState { on: boolean; used: number; daily: number }
export const useAi = create<AiState>(() => ({ on: false, used: 0, daily: 0 }))
export async function refreshAi(): Promise<void> {
  if (useWorkspace.getState().phase !== 'in') return useAi.setState({ on: false })
  const s = await api<AiState>('GET', '/ai').catch(() => null)
  if (s) useAi.setState(s)
}
/** Null when nobody is signed in or no service is connected. */
export function useAiProvider(): AiProvider | null {
  const phase = useWorkspace((s) => s.phase), on = useAi((s) => s.on)
  useEffect(() => { void refreshAi() }, [phase])
  return on && phase === 'in' ? server : null
}
