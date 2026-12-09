import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Served from https://<user>.github.io/harp-glissando-studio/
  base: '/harp-glissando-studio/',
  server: {
    host: true,
    port: 5173
  },
  build: {
    outDir: 'dist',
    // The hand-tracking model (TensorFlow.js) is loaded on demand and is large by nature.
    chunkSizeWarningLimit: 1700
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
})
