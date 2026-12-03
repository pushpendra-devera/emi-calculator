import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // e2e/ is for Playwright (real browser), run with `npm run e2e`, not Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    setupFiles: './src/test/setup.ts',
    // Vitest blanks CSS imports by default. Let `?raw` imports through so
    // contrast.test.ts can read the real stylesheet; everything else stays blank.
    css: { include: [/\?raw/] },
  },
})
