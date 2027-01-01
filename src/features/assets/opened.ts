import { create } from 'zustand'

/** The file whose preview is open, if any. The window itself is mounted once, in LibraryHost. */
export const useDetails = create<{ id: string | null }>(() => ({ id: null }))
export const showDetails = (id: string | null): void => useDetails.setState({ id })
