import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: 5175,
    open: true,
    // Dev mirrors production, where the express server serves both the UI
    // and /api from one origin.
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.PORT || 47046}`,
        changeOrigin: true,
      },
    },
  },
})
