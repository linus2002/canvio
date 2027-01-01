import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { cloudPlugin } from './server/sanity.mjs'
import { workspacePlugin } from './server/workspace/plugin.mjs'

export default defineConfig(({ mode }) => ({
  // Names without VITE_ stay on the server. The browser code never gets them.
  plugins: [react(), tailwindcss(), cloudPlugin(() => loadEnv(mode, process.cwd(), 'SANITY_')), workspacePlugin(() => loadEnv(mode, process.cwd(), 'CANVIO_'))],
  resolve: { alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)), '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node',
    // The server tests hash real passwords, so a busy computer needs patience and not more work at once.
    testTimeout: 30_000, hookTimeout: 30_000, maxWorkers: 3 },
}))
