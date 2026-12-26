// App-wide state (Svelte 5 runes).
import { api } from './api.js';
import { SCALES } from './fmt.js';
import { APP_ICONS, DEFAULT_ICON } from './app-icons.js';
import { androidIndexFiles, nativeAppIcon } from './desktop.js';

const SCALE_KEYS = SCALES.map((x) => x[0]);

export const app = $state({
  status: null,
  settings: {},
  route: parse(location.hash),
  toasts: [],
  dialog: null,
  viewer: null, // { items, index, filter }
  editor: null, // { item, onDone(id, copy) }
  sel: new Set(),
  selecting: false,
  lastSel: null,
  scale: SCALE_KEYS.includes(localStorage.getItem('fg-scale')) ? localStorage.getItem('fg-scale') : 'month',
  unlocked: false,
  protect: false, // open Hidden with the encryption setup
  copyOnly: new Set(), // items another app handed over without letting us change its file
  rev: 0, // bump to make lists reload
});

/** #/albums/3?q=x -> { name: 'albums', id: '3', params } */
export function parse(hash) {
  const h = (hash || '').replace(/^#\/?/, '');
  const [path, query = ''] = h.split('?');
  const [name = 'library', id = null, sub = null] = path.split('/').filter(Boolean);
  return { name, id, sub, params: Object.fromEntries(new URLSearchParams(query)) };
}

export function go(path) {
  const h = '#/' + path.replace(/^#?\/?/, '');
  if (location.hash !== h) location.hash = h;
}

addEventListener('hashchange', () => {
  app.route = parse(location.hash);
  clearSel();
});

export function toast(text, opt = {}) {
  const t = { id: Math.random(), text, action: opt.action, onAction: opt.onAction, kind: opt.kind || '' };
  app.toasts = [...app.toasts.slice(-2), t];
  setTimeout(() => (app.toasts = app.toasts.filter((x) => x.id !== t.id)), opt.ms || 4200);
}

export function errToast(e) {
  toast(e?.message ? cap(e.message) : 'Something went wrong', { kind: 'err' });
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Opens a dialog and resolves with the pressed button's value (and the input text). */
export function ask(d) {
  return new Promise((resolve) => {
    app.dialog = { ...d, resolve: (v) => { app.dialog = null; resolve(v); } };
  });
}

export async function confirm(title, body, ok = 'OK', danger = false) {
  const r = await ask({ title, body, buttons: [{ label: 'Cancel', value: false }, { label: ok, value: true, kind: danger ? 'dan' : 'pri' }] });
  return r === true;
}

export async function prompt(title, value = '', ok = 'Save', placeholder = '') {
  const r = await ask({ title, input: { value, placeholder }, buttons: [{ label: 'Cancel', value: null }, { label: ok, value: 'ok', kind: 'pri' }] });
  return r && r.value === 'ok' ? r.text.trim() : null;
}

export async function secret(title, ok = 'OK', body = '') {
  const r = await ask({ title, body, input: { value: '', type: 'password' }, buttons: [{ label: 'Cancel', value: null }, { label: ok, value: 'ok', kind: 'pri' }] });
  return r && r.value === 'ok' ? r.text : null;
}

export function clearSel() {
  app.sel = new Set();
  app.selecting = false;
  app.lastSel = null;
}

export function refresh() {
  app.rev++;
  loadStatus();
  androidIndexFiles();
}

export async function loadStatus() {
  try {
    app.status = await api.status();
    app.unlocked = !!app.status.unlocked;
  } catch (e) {
    app.status = { error: e.message };
  }
}

export async function loadSettings() {
  try {
    app.settings = await api.settings();
    Promise.resolve(applyIcon()).catch(() => {});
  } catch {
    app.settings = {};
  }
  applyTheme();
}

/** Offline mode: FluidGallery makes no connections of its own. */
export const isOffline = () => app.settings?.offline === true || app.settings?.offline === 'true';

export async function setOffline(on) {
  await setSetting('offline', on);
  toast(on ? 'Offline mode is on. No backups to other places, sync or update checks.' : 'Offline mode is off');
}

export async function setSetting(k, v) {
  app.settings = { ...app.settings, [k]: v };
  applyTheme();
  try {
    await api.saveSettings({ [k]: v });
  } catch (e) {
    errToast(e);
  }
}

/** The app icon picked in Settings, or the default one. */
export const iconId = () => (APP_ICONS.some(([k]) => k === app.settings?.app_icon) ? app.settings.app_icon : DEFAULT_ICON);
/** Its picture; at 32 px and below the simpler drawing. */
export const iconSrc = (size = 64, id = iconId()) => `/icons/${id}${size <= 32 ? '-small' : ''}.svg`;

/** Shows the picked icon on the browser tab, and on the app itself where the system allows it. */
function applyIcon() {
  document.getElementById('tab-icon')?.setAttribute('href', iconSrc(32));
  return nativeAppIcon(iconId());
}

export async function setAppIcon(id) {
  const saved = setSetting('app_icon', id);
  try {
    await applyIcon();
  } catch (e) {
    errToast(e);
  }
  await saved;
}

// Themes from the approved mockup: [key, name, accent, background].
export const LOOKS = [
  ['fluid', 'FluidGallery', '#0b62f5', 'neutral'], ['ocean', 'Ocean', '#0e8fa3', 'cool'], ['forest', 'Forest', '#1f8a4c', 'warm'],
  ['sunset', 'Sunset', '#e0603a', 'warm'], ['grape', 'Grape', '#7b4fe0', 'tinted'], ['rose', 'Rose', '#d14b7f', 'tinted'],
  ['mint', 'Mint', '#12a383', 'cool'], ['graphite', 'Graphite', '#4b5563', 'neutral'], ['midnight', 'Midnight', '#5b8cff', 'oled'],
];
export const SURF = { neutral: null, warm: '#c89b6d', cool: '#6d8fc8' };

export function applyTheme() {
  const s = app.settings;
  const t = s.theme || 'system';
  const root = document.documentElement;
  if (t === 'system') delete root.dataset.theme;
  else root.dataset.theme = t;
  const r = root.style;
  const acc = /^#[0-9a-f]{6}$/i.test(s.accent || '') ? s.accent : null;
  for (const k of ['--acc', '--r', '--bg', '--bg2', '--bg3', '--line']) r.removeProperty(k);
  if (acc) r.setProperty('--acc', acc);
  if (s.radius != null && s.radius !== '') r.setProperty('--r', `${Number(s.radius)}px`);
  // Larger text (and everything with it) and reduce motion.
  const z = { large: 1.12, larger: 1.25 }[s.text_size];
  if (z) r.zoom = String(z); else r.removeProperty('zoom');
  const rm = s.motion === 'reduce' || (s.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  root.classList.toggle('reduce-motion', rm);
  const surf = s.surface || 'neutral';
  const tint = surf === 'tinted' ? acc || '#0b62f5' : SURF[surf];
  const oled = !!s.oled;
  if (!tint && !oled) return;
  const mx = (p, base) => (tint ? `color-mix(in srgb,${tint} ${p}%,${base})` : base);
  const d0 = oled ? '#000000' : mx(7, '#0b0c0e'), d1 = oled ? '#0d0d0e' : mx(10, '#16181b'), d2 = oled ? '#18191b' : mx(13, '#1f2226');
  r.setProperty('--bg', `light-dark(${mx(4, '#ffffff')},${d0})`);
  r.setProperty('--bg2', `light-dark(${mx(9, '#f4f5f7')},${d1})`);
  r.setProperty('--bg3', `light-dark(${mx(14, '#e9ebef')},${d2})`);
  r.setProperty('--line', `light-dark(${mx(12, '#e2e5ea')},${mx(12, '#2a2e34')})`);
}

/** Saves several settings at once. */
export async function setSettings(p) {
  app.settings = { ...app.settings, ...p };
  applyTheme();
  try {
    await api.saveSettings(p);
  } catch (e) {
    errToast(e);
  }
}

export function setScale(s) {
  app.scale = s;
  localStorage.setItem('fg-scale', s);
}
