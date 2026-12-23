import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// the 3D engine is asked for together with the page instead of after it
const early = (): Plugin => ({
  name: 'early', apply: 'build',
  transformIndexHtml: { order: 'post', handler: (_html, { bundle }) => {
    const find = (n: string) => Object.values(bundle ?? {}).find((c) => c.type === 'chunk' && c.name === n) as { fileName: string; imports: string[] } | undefined
    const e = find('Experience'); if (!e) throw new Error('the engine chunk was not found')
    return [...new Set([e.fileName, ...e.imports])].map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: './' + f }, injectTo: 'head' as const }))
  } },
})

export default defineConfig({
  plugins: [react(), early()],
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
