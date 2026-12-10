import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app') });

if ('serviceWorker' in navigator && !window.__TAURI__ && !import.meta.env.DEV) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
