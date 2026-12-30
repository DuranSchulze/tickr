import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Separate from the default config so `pnpm test` never runs the benchmark.
export default defineConfig({
  resolve: {
    alias: { '#': fileURLToPath(new URL('../src', import.meta.url)) },
  },
  test: {
    include: ['perf/external-api.perf.ts'],
    testTimeout: 600_000,
    hookTimeout: 600_000,
    disableConsoleIntercept: true,
  },
})
