/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visionProxyPlugin } from './vite-plugin-vision-proxy';

export default defineConfig({
  // Relative base so the build works from any path (e.g. GitHub Pages project sites).
  base: './',
  plugins: [react(), visionProxyPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('/src/data/plantCatalog.ts') ||
            id.includes('/src/data/plantCatalogZone7.ts') ||
            id.includes('/src/data/plantCatalogOrnamentals.ts')
          ) {
            return 'plant-catalog';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**'],
    reporters: process.env.CI || !process.stdout.isTTY ? ['dot'] : ['default'],
  },
});
