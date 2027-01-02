import { create } from 'zustand'
import { uid } from '@/utils'

export interface Toast {
  id: string
  text: string
  tone: 'info' | 'success' | 'error'
  action?: { label: string; run: () => void }
}

interface ConfirmRequest {
  title: string
  body: string
  confirmLabel: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

interface PromptRequest {
  title: string
  label: string
  value: string
  confirmLabel: string
  resolve: (value: string | null) => void
}

interface UiState {
  toasts: Toast[]
  confirm: ConfirmRequest | null
  prompt: PromptRequest | null
  createOpen: boolean
  setCreateOpen: (open: boolean) => void
  dismiss: (id: string) => void
}

export const useUi = create<UiState>((set) => ({
  toasts: [],
  confirm: null,
  prompt: null,
  createOpen: false,
  setCreateOpen: (createOpen) => set({ createOpen }),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

/** With `stay` it waits for an answer: for what somebody would be sorry to miss. */
export function toast(text: string, tone: Toast['tone'] = 'info', action?: Toast['action'], stay = false): void {
  const id = uid()
  useUi.setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone, action }] }))
  if (!stay) setTimeout(() => useUi.getState().dismiss(id), tone === 'error' || action ? 7000 : 3500)
}

export const askConfirm = (o: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> =>
  new Promise((resolve) =>
    useUi.setState({ confirm: { ...o, resolve: (ok) => { useUi.setState({ confirm: null }); resolve(ok) } } }))

export const askText = (o: Omit<PromptRequest, 'resolve'>): Promise<string | null> =>
  new Promise((resolve) =>
    useUi.setState({ prompt: { ...o, resolve: (v) => { useUi.setState({ prompt: null }); resolve(v) } } }))
