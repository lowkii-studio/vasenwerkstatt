import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const includeWildwuchs = Boolean(process.env.WILDWUCHS);

export default defineConfig({
  base: './',
  // Wildwuchs / Lampenwerkstatt wird nie versehentlich mit der GPL-Vasenwerkstatt ausgeliefert:
  // nur mit WILDWUCHS=1 im Build (Dev-Server zeigt /wildwuchs.html immer).
  // sourcemap: false verhindert, dass Original-TypeScript-Code im Produktions-Build landet.
  plugins: [
    {
      name: 'strip-organic-when-free-build',
      closeBundle() {
        if (!includeWildwuchs) {
          fs.rmSync(path.resolve(import.meta.dirname, 'dist/organic'), { recursive: true, force: true });
        }
      },
    },
  ],
  build: {
    sourcemap: false,
    ...(includeWildwuchs
      ? { rollupOptions: { input: ['index.html', 'wildwuchs.html'] } }
      : {}),
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
});
