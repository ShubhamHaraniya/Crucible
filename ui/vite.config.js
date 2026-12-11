import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// /api goes to FastAPI so the session cookie is first-party (in production, vercel.json rewrites it).
const proxy = { '/api': { target: process.env.API_URL || 'http://localhost:8000', changeOrigin: false } }

export default defineConfig({
  plugins: [react()],
  // The worker imports ../backend/app/harness.py (one harness for the browser and the content pipeline).
  server: { proxy, fs: { allow: ['..'] } },
  preview: { proxy },
  worker: { format: 'es' },
})
