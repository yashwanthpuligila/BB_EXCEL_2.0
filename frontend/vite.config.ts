import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const appVersion: string = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')).version

/** Short commit of the source being built; "-dirty" when tracked files have uncommitted changes. */
function buildCommit(): string {
  if (process.env.BB_BUILD_COMMIT) return process.env.BB_BUILD_COMMIT
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    const sha = execSync('git rev-parse --short=7 HEAD', { cwd: __dirname }).toString().trim()
    const dirty = execSync('git status --porcelain --untracked-files=no', { cwd: __dirname }).toString().trim()
    return dirty ? `${sha}-dirty` : sha
  } catch {
    return 'unknown'
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Baked into the bundle, so the interface itself says which build it is (a cached old
  // interface cannot borrow the new version number from the server).
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUILD_COMMIT__: JSON.stringify(buildCommit()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __RELEASE_BUILD__: JSON.stringify(process.env.BB_RELEASE_BUILD === '1'),
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
