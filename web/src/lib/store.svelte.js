// App-wide state (Svelte 5 runes).
import { api } from './api.js';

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
  scale: localStorage.getItem('fg-scale') || 'days',
  unlocked: false,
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
  setTimeout(() => (app.toasts = app.toasts.filter((x) => x !== t)), opt.ms || 4200);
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
  } catch {
    app.settings = {};
  }
  applyTheme();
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

export function applyTheme() {
  const t = app.settings.theme || 'system';
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  const acc = app.settings.accent;
  if (acc && /^#[0-9a-f]{6}$/i.test(acc)) document.documentElement.style.setProperty('--acc', acc);
  else document.documentElement.style.removeProperty('--acc');
}

export function setScale(s) {
  app.scale = s;
  localStorage.setItem('fg-scale', s);
}
