// In-app updates (About and updates), the way FluidMessages does them: a daily check while
// the app is open (it can be turned off), Check for updates, and Update now where this copy
// can update itself. The server does the work (crates/fg-server/src/updates.rs): it asks
// GitHub, downloads the release file, and checks it against the release's signed checksums
// before anything changes. On Android it then hands the APK to Android's installer.
import { api } from './api.js';
import { ask, go, isOffline, toast } from './store.svelte.js';
import { isAndroid } from './desktop.js';

const DAY = 24 * 3600 * 1000;
const AUTO = 'fg-updates-auto';
const LAST = 'fg-updates-last';
const PROMPTED = 'fg-updates-prompted';

export const updates = $state({
  info: null, // how this copy updates (GET /api/update)
  plan: null, // the last check's answer
  checking: false,
  status: '', // a line under the buttons
  job: null, // download/install progress
  auto: localStorage.getItem(AUTO) !== '0',
  last: Number(localStorage.getItem(LAST)) || 0,
});

/** The app store an Android copy came from, when one keeps it up to date. */
export function androidStore() {
  if (!isAndroid) return '';
  try { return window.FluidGalleryAndroid?.store?.() || ''; } catch { return ''; }
}

export function setAuto(on) {
  updates.auto = on;
  localStorage.setItem(AUTO, on ? '1' : '0');
}

export async function loadInfo() {
  try {
    updates.info = await api.update();
    const j = updates.info.job;
    if (j && ['downloading', 'installing'].includes(j.phase)) follow();
  } catch { /* older server */ }
}

/** Asks GitHub for the newest release. Manual checks always report what they found. */
export async function check(manual = true) {
  if (updates.checking || androidStore()) return null;
  updates.checking = true;
  if (manual) updates.status = 'Checking GitHub for updates…';
  try {
    const p = await api.update(true);
    updates.plan = p;
    updates.info = p;
    updates.last = Date.now();
    localStorage.setItem(LAST, String(updates.last));
    updates.status = p.available ? `FluidGallery ${p.latest} is available.` : 'You’re up to date.';
    return p;
  } catch (e) {
    if (manual) updates.status = `Couldn’t check for updates: ${e.message}. Try again when you’re online.`;
    return null;
  } finally {
    updates.checking = false;
  }
}

/** Once a day while the app is open, unless turned off: offers a new version once. */
export async function autoCheck() {
  if (!updates.auto || isOffline() || androidStore() || Date.now() - updates.last < DAY) return;
  const p = await check(false);
  if (!p?.available || localStorage.getItem(PROMPTED) === p.latest) return;
  localStorage.setItem(PROMPTED, p.latest);
  const self = p.method === 'button';
  const r = await ask({
    title: 'Update available',
    body: self
      ? `FluidGallery ${p.latest} is available. Update now? ${isAndroid ? 'Android will ask you to confirm.' : 'FluidGallery restarts on the new version.'}`
      : `FluidGallery ${p.latest} is available. About and updates shows how to update this copy.`,
    buttons: [{ label: 'Later', value: false }, { label: self ? 'Update now' : 'Show me', value: true, kind: 'pri' }],
  });
  if (!r) return;
  go('about');
  if (self) install();
}

let following = false;

/** Update now: the server downloads, checks and installs; this follows along. */
export async function install() {
  const p = updates.plan;
  if (!p?.available || p.method !== 'button') return;
  try {
    updates.job = await api.startUpdate(p.latest);
    follow();
  } catch (e) {
    updates.status = `Couldn’t update: ${e.message}`;
  }
}

async function follow() {
  if (following) return;
  following = true;
  try {
    for (;;) {
      const j = await api.updateProgress().catch(() => null);
      if (j) updates.job = j;
      if (!j || j.phase === 'error') {
        updates.status = j ? `Couldn’t update: ${j.error}.` : 'Lost touch with FluidGallery while updating.';
        return;
      }
      if (j.phase === 'ready') return handToAndroid(j);
      if (j.phase === 'restarting') return restarted(j.version);
      await new Promise((r) => setTimeout(r, 1000));
    }
  } finally {
    following = false;
  }
}

function handToAndroid(j) {
  updates.status = 'Update checked. Confirm it in Android’s installer.';
  let err = '';
  try { err = window.FluidGalleryAndroid?.install?.(j.file) ?? 'This version of the app can’t open the installer.'; } catch (e) { err = e.message; }
  if (err) updates.status = err;
  updates.job = null;
}

/** The desktop app closes and opens again by itself; a server is waited for, then reloaded. */
async function restarted(version) {
  updates.status = `Updated. Restarting on ${version}…`;
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const s = await api.status().catch(() => null);
    if (s?.version === version) {
      toast(`Updated to FluidGallery ${version}`);
      setTimeout(() => location.reload(), 600);
      return;
    }
  }
  updates.status = `Updated to ${version}. Open FluidGallery again if it didn’t restart.`;
}
