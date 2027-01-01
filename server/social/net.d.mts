export class PlatformError extends Error {
  constructor(kind: 'auth' | 'limit' | 'temporary' | 'refused' | 'unsure', message: string, more?: { after?: number; code?: string })
  kind: 'auth' | 'limit' | 'temporary' | 'refused' | 'unsure'
  after: number
  code: string
}
