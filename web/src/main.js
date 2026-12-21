import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { startLayout } from './lib/layout.svelte.js';

// Pick the layout from the window before the first paint, then follow it.
startLayout();

mount(App, { target: document.getElementById('app') });

if ('serviceWorker' in navigator && !window.__TAURI__ && !import.meta.env.DEV) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
