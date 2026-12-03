import { defineConfig, devices } from '@playwright/test'

const onCI = Boolean(process.env['CI'])

/**
 * Real-browser tests. The unit tests run in jsdom, which has no layout engine,
 * so they cannot see overflow, a button moving under the mouse, or a focus ring.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: onCI,
  retries: onCI ? 1 : 0,
  reporter: onCI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Locally, drive the Chrome that is already installed (nothing to download).
        // CI installs Playwright's own Chromium instead (see .github/workflows/ci.yml).
        ...(onCI ? {} : { channel: 'chrome' as const }),
      },
    },
  ],
  // Test the production build, which is what ships.
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !onCI,
    timeout: 120_000,
  },
})
