import type { Plugin } from 'vite'
export function workspacePlugin(readEnv: () => Record<string, string | undefined>): Plugin
