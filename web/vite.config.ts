import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative base so the built site works from any host or sub-path
// (Cloudflare Pages, a preview URL, or a local file server).
export default defineConfig({
  base: './',
  plugins: [react()],
})
