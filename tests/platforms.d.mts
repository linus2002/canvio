// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
export interface Platforms { url: string; posts: Any[]; calls: Any[]; tokens: Map<string, { who: string; until: number }>; trouble: { match: RegExp; times?: number; status?: number; body?: unknown; headers?: Record<string, string>; drop?: boolean; after?: boolean }[]; revoked: string[]; refreshed: number; broken?: boolean; unaudited?: boolean; forcePrivate?: boolean; quota?: number; scopes?: string[]; googleLife?: number; xLife?: number; processing: number; privacy: string[]; expire(who: string): void; stop(): Promise<unknown> }
export function platforms(port?: number): Promise<Platforms>
export const MAIL_KEYS: Record<'mailchimp' | 'brevo' | 'sendgrid', string>
export const KEYS: Record<string, string>
