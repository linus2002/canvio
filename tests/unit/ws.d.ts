declare module 'ws' {
  import type { EventEmitter } from 'node:events'
  export class WebSocket extends EventEmitter {
    constructor(url: string, options?: { headers?: Record<string, string> })
    readyState: number
    send(data: string | Uint8Array): void
    close(code?: number, reason?: string): void
    terminate(): void
    static readonly OPEN: number
  }
  export default WebSocket
}
