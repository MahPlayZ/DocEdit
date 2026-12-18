import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    target: 'chrome120',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 12000,
    reportCompressedSize: false,
  },
});
