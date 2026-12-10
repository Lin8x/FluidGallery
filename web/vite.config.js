import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  build: { target: 'es2022', cssCodeSplit: false, sourcemap: false, reportCompressedSize: true, modulePreload: { polyfill: false } },
  server: { proxy: { '/api': process.env.FG_API || 'http://127.0.0.1:8787' } },
});
