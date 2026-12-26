// Things you can do to one or more items, shared by the grid and the viewer.
import { api } from './api.js';
import { app, ask, confirm, errToast, go, prompt, refresh, toast } from './store.svelte.js';
import { plural } from './fmt.js';
import { androidShare } from './desktop.js';

const n = (ids) => plural(ids.length, 'item');

export async function favorite(ids, on = true) {
  try {
    await api.patch(ids, { fav: on });
    toast(on ? `Added ${n(ids)} to Favorites` : `Removed ${n(ids)} from Favorites`);
    refresh();
  } catch (e) { errToast(e); }
}

/** Hiding for the first time without encryption: other apps would still show these. */
async function offerProtect() {
  const st = app.status || {};
  if (st.encrypted || st.readOnly || localStorage.getItem('fg-hide-asked')) return 'hide';
  const r = await ask({
    title: 'Lock hidden photos away from other apps too?',
    body: 'Without encryption, hidden photos only leave FluidGallery’s library. Other gallery apps and file managers can still open them.\n\nSetting it up takes a minute: a PIN or password, and a recovery key to write down.',
    buttons: [{ label: 'Cancel', value: null }, { label: 'Just hide', value: 'hide' }, { label: 'Set up', value: 'setup', kind: 'pri' }],
  });
  if (r) localStorage.setItem('fg-hide-asked', '1');
  return r;
}

export async function hide(ids, on = true) {
  const how = on ? await offerProtect() : 'show';
  if (!how) return;
  try {
    await api.patch(ids, { hidden: on });
    if (how === 'setup') {
      app.protect = true;
      app.viewer = null;
      go('hidden');
    } else {
      // Showing them again needs Hidden to be open when it's locked.
      const undo = on && (!app.status?.lockSet || app.unlocked);
      toast(on ? `Hid ${n(ids)}. Find them in Hidden.` : `${n(ids)} back in the library`, undo ? { action: 'Undo', onAction: () => hide(ids, false) } : {});
    }
    refresh();
  } catch (e) { errToast(e); }
}

export async function trash(ids) {
  try {
    await api.trash(ids);
    const days = Number(app.settings.trash_days || 30);
    toast(`Moved ${n(ids)} to Recently deleted. ${days ? `Deleted for good after ${days} days.` : ''}`, { action: 'Undo', onAction: () => restore(ids), ms: 7000 });
    refresh();
  } catch (e) { errToast(e); }
}

export async function restore(ids) {
  try {
    await api.restore(ids);
    toast(`Restored ${n(ids)}`);
    refresh();
  } catch (e) { errToast(e); }
}

export async function purge(ids) {
  if (!(await confirm(`Delete ${n(ids)} for good?`, 'The files are removed from this device. This can’t be undone.', 'Delete for good', true))) return false;
  try {
    const r = await api.purge(ids);
    toast(`Deleted ${plural(r.deleted, 'item')} for good`);
    refresh();
    return true;
  } catch (e) { errToast(e); return false; }
}

export async function addToAlbum(ids) {
  let albums = [];
  try { albums = await api.albums(); } catch (e) { return errToast(e); }
  const v = await ask({
    title: `Add ${n(ids)} to an album`,
    choices: [
      { label: 'New album…', value: 'new' },
      ...albums.map((a) => ({ label: a.name, sub: plural(a.count, 'item'), value: a.id, thumb: a.cover ? api.thumbUrl(a.cover) : null })),
    ],
    buttons: [{ label: 'Cancel', value: null }],
  });
  if (v == null) return;
  try {
    if (v === 'new') {
      const name = await prompt('New album', '', 'Create', 'Album name');
      if (!name) return;
      await api.createAlbum(name, ids);
      toast(`Made “${name}” with ${n(ids)}`);
    } else {
      const r = await api.addToAlbum(v, ids);
      const a = albums.find((x) => x.id === v);
      toast(r.added ? `Added ${plural(r.added, 'item')} to “${a.name}”` : `Already in “${a.name}”`);
    }
    refresh();
  } catch (e) { errToast(e); }
}

export async function removeFromAlbum(album, ids) {
  try {
    await api.removeFromAlbum(album, ids);
    toast(`Removed ${n(ids)} from the album. They’re still in your library.`, { action: 'Undo', onAction: async () => { await api.addToAlbum(album, ids); refresh(); } });
    refresh();
  } catch (e) { errToast(e); }
}

export async function notPerson(person, ids) {
  try {
    const r = await api.notPerson(person, ids);
    toast(r.removed ? `Removed from this person in ${n(ids)}. Photos stay in your library.` : 'Those photos weren’t matched to this person');
    refresh();
  } catch (e) { errToast(e); }
}

function fire(url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.append(a);
  a.click();
  a.remove();
}

/** Downloads originals. `clean` removes location, camera and dates first. */
export function download(items, clean = app.settings.strip_on_share !== false) {
  items.forEach((it, i) => setTimeout(() => fire(api.fileUrl(it.id, clean ? { strip: 1 } : { download: 1 })), i * 350));
  toast(clean ? `Downloading ${n(items)} without location, camera or date details` : `Downloading ${n(items)}`);
}

/** Shares through the system share sheet when the browser has one, else downloads. */
export async function share(items) {
  const clean = app.settings.strip_on_share !== false;
  const files = items.map((it) => ({ url: api.fileUrl(it.id, clean ? { strip: 1 } : {}), name: it.name, mime: it.mime }));
  const sheet = androidShare(files);
  if (sheet) {
    if (items.some((it) => it.kind === 'video') || items.length > 3) toast(`Getting ${n(items)} ready to share…`);
    try { await sheet; } catch (e) { errToast(e); }
    return;
  }
  if (navigator.canShare && items.length <= 10) {
    try {
      const blobs = await Promise.all(files.map(async (f) => {
        const r = await fetch(f.url);
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'could not prepare the file');
        return new File([await r.blob()], f.name, { type: f.mime });
      }));
      if (navigator.canShare({ files: blobs })) {
        await navigator.share({ files: blobs });
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      if (e.message) return errToast(e);
    }
  }
  download(items, clean);
}
