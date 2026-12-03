import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    // Vitest blanks CSS imports by default. Let `?raw` imports through so
    // contrast.test.ts can read the real stylesheet; everything else stays blank.
    css: { include: [/\?raw/] },
  },
})
