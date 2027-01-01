import type { Plugin } from 'vite'
export function cloudPlugin(readEnv: () => Record<string, string | undefined>): Plugin
