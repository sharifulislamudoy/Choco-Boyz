import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  workers: 3,
  fullyParallel: true,
  use: {
    actionTimeout: 6000, baseURL: 'http://localhost:4173', viewport: { width: 360, height: 740 }, hasTouch: true },
  webServer: [
    { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI, timeout: 120_000 },
    { command: 'npx tsx server/dev.ts --test', url: 'http://localhost:8787/api/health', reuseExistingServer: false },
  ],
})
