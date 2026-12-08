import { defineConfig } from '@playwright/test';

// Läuft mit dem installierten Google Chrome (kein Browser-Download). Eigener Port, damit ein laufender Dev-Server nicht stört.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 1,
  use: {
    channel: 'chrome',
    baseURL: process.env.BASE_URL ?? 'http://localhost:5174',
    viewport: { width: 1280, height: 800 },
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: process.env.BASE_URL ? undefined : { command: 'npx vite --port 5174 --strictPort --bypass-lock', url: 'http://localhost:5174', reuseExistingServer: true, timeout: 60_000 },
});
