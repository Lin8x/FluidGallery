import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  // cssTarget: the stylesheets group rules by layout with CSS nesting; flatten it for older WebViews
  // (Android System WebView before 112, WebKitGTK before 2.42) that don't read nesting.
  build: { target: 'es2022', cssTarget: ['chrome100', 'safari15', 'firefox100'], cssCodeSplit: false, sourcemap: false, reportCompressedSize: true, modulePreload: { polyfill: false } },
  server: { proxy: { '/api': process.env.FG_API || 'http://127.0.0.1:8787' } },
});
