import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { exclude: ['hunspell-asm'] },
  resolve: {
    alias: [
      {
        find: /hunspell-asm\/dist\/esm\/lib\/node\/hunspell\.js/,
        replacement: 'hunspell-asm/dist/esm/lib/browser/hunspell.js',
      },
      {
        find: /hunspell-asm\/dist\/cjs\/lib\/node\/hunspell\.js/,
        replacement: 'hunspell-asm/dist/cjs/lib/browser/hunspell.js',
      },
    ],
  },
  build: {
    outDir: 'dist',
    target: 'chrome120',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 12000,
    reportCompressedSize: false,
    // The app's own code and its dependencies are separate files. Both load from the same
    // folder, so nothing changes for the person using it; the build stops needing one
    // giant string in memory, which is what kept killing it on a small machine.
    rollupOptions: {
      output: {
        manualChunks(id) {
          return id.includes('node_modules') ? 'vendor' : undefined;
        },
      },
    },
  },
});
