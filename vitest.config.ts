import { defineConfig } from 'vitest/config'

// Test separati dalla configurazione dell'app (niente PWA durante i test)
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'bench/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
})
