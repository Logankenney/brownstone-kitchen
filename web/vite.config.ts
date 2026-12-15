import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `vite build --mode single` emits one self-contained index.html (used for the private preview).
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  build: mode === 'single'
    ? { outDir: 'dist-single', assetsInlineLimit: 100_000_000, cssCodeSplit: false, rollupOptions: { output: { inlineDynamicImports: true } } }
    : { outDir: 'dist' },
}))
