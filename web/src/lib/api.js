// Thin client for the FluidGallery server API. Every call is same-origin.

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

let onUnauthorized = () => {};
let onLocked = () => {};
export function setLockedHandler(f) {
  onLocked = f;
}
export function setUnauthorizedHandler(f) {
  onUnauthorized = f;
}

// 401 from these means a wrong PIN or key, not that the sign-in ended.
const ASKS_PIN = new Set(['/api/login', '/api/lock', '/api/lock/unlock', '/api/app/unlock', '/api/vault/setup', '/api/vault/recover']);

async function req(method, path, body) {
  const opt = { method, headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    opt.headers['content-type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const r = await fetch(path, opt);
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) {
    if (r.status === 423) onLocked();
    if (r.status === 401 && path !== '/api/login' && !ASKS_PIN.has(path)) onUnauthorized();
    throw new ApiError(r.status, (data && data.error) || r.statusText, data);
  }
  return data;
}

const qs = (o) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? '?' + s : '';
};

const KINDS = ['photo', 'video', 'gif', 'live'];

export const api = {
  status: () => req('GET', '/api/status'),
  login: (password) => req('POST', '/api/login', { password }),
  logout: () => req('POST', '/api/logout'),

  items: (f) => req('GET', '/api/items' + qs(f)),
  /** Every item of a view in order, in short form: { id, taken, v, size, kind, fav, missing, duration }. */
  index: async (f) => {
    const { rows } = await req('GET', '/api/index' + qs(f));
    return rows.map(([id, taken, mtime, size, flags, duration]) => ({
      id, taken, size, v: `${mtime.toString(36)}-${size.toString(36)}`, kind: KINDS[flags & 3], fav: (flags & 4) > 0, missing: (flags & 8) > 0, duration,
    }));
  },
  item: (id) => req('GET', `/api/items/${id}`),
  /** The desktop and Android apps: the item for a file another app opened. `add` puts it in the
   *  library; otherwise it's out of sight there, and `openDone` lets go of it. */
  openPath: (path, add = false) => req('POST', '/api/open', { path, add }),
  openDone: (ids, saved_back) => req('POST', '/api/open/done', { ids, saved_back }),
  patch: (ids, p) => req('PATCH', '/api/items', { ids, ...p }),
  trash: (ids) => req('POST', '/api/items/trash', { ids }),
  restore: (ids) => req('POST', '/api/items/restore', { ids }),
  purge: (ids) => req('POST', '/api/items/purge', { ids }),
  timeline: (f) => req('GET', '/api/timeline' + qs(f)),
  places: (cell) => req('GET', '/api/places' + qs({ cell })),
  cameras: () => req('GET', '/api/cameras'),
  cleanup: () => req('GET', '/api/cleanup'),
  cleanupList: (kind) => req('GET', `/api/cleanup/${kind}`),

  albums: () => req('GET', '/api/albums'),
  album: (id) => req('GET', `/api/albums/${id}`),
  createAlbum: (name, ids = []) => req('POST', '/api/albums', { name, ids }),
  updateAlbum: (id, p) => req('PATCH', `/api/albums/${id}`, p),
  deleteAlbum: (id) => req('DELETE', `/api/albums/${id}`),
  addToAlbum: (id, ids) => req('POST', `/api/albums/${id}/items`, { ids }),
  removeFromAlbum: (id, ids) => req('DELETE', `/api/albums/${id}/items`, { ids }),
  albumShare: (id) => req('GET', `/api/albums/${id}/share`),
  setAlbumShare: (id, p) => req('PUT', `/api/albums/${id}/share`, p),
  stopAlbumShare: (id) => req('DELETE', `/api/albums/${id}/share`),
  mergeAlbums: (into, from) => req('POST', '/api/albums/merge', { into, from }),

  folders: () => req('GET', '/api/folders'),
  detectFolders: () => req('GET', '/api/folders/detect'),
  /** The folders right inside `path` (the library's folders without it), for Folders. */
  browseFolders: (path) => req('GET', '/api/folders/browse' + qs({ path })),
  hiddenFolders: () => req('GET', '/api/folders/hidden'),
  hideFolder: (path) => req('POST', '/api/folders/hidden', { path }),
  showFolder: (path) => req('DELETE', '/api/folders/hidden', { path }),
  folderReport: () => req('GET', '/api/folders/report'),
  addFolder: (path) => req('POST', '/api/folders', { path }),
  removeFolder: (path) => req('DELETE', '/api/folders', { path }),
  scan: () => req('POST', '/api/scan'),
  scanPaths: (paths, removed = false) => req('POST', '/api/scan/paths', { paths, removed }),
  /** The library's change number; waits up to 25 s for it to move from `since`. Plain fetch:
   * this runs all the time, and a refusal shouldn't show the sign-in or lock screen. */
  changes: async (since, signal) => {
    const r = await fetch('/api/changes' + (since == null ? '' : `?since=${since}`), { credentials: 'same-origin', signal });
    if (!r.ok) throw new ApiError(r.status, r.statusText);
    return r.json();
  },

  settings: () => req('GET', '/api/settings'),
  resetSettings: () => req('DELETE', '/api/settings'),
  saveSettings: (s) => req('PUT', '/api/settings', s),

  lock: () => req('GET', '/api/lock'),
  setPin: (pin, kind, current) => req('PUT', '/api/lock', { pin, kind, current }),
  appState: () => req('GET', '/api/app'),
  setApp: (p) => req('PUT', '/api/app', p),
  appUnlock: (pin) => req('POST', '/api/app/unlock', { pin }),
  appLock: () => req('POST', '/api/app/lock'),
  setAppPin: (kind, pin) => req('PUT', '/api/app/pin', { kind, pin }),
  removeAppPin: (kind) => req('DELETE', `/api/app/pin/${kind}`),
  decoyPreview: (cfg) => req('GET', '/api/app/decoy' + qs({ cfg: JSON.stringify(cfg) })),
  saveDecoy: (cfg, ids) => req('PUT', '/api/app/decoy', { cfg, ids }),
  leaks: () => req('GET', '/api/hidden/leaks'),
  unlock: (pin) => req('POST', '/api/lock/unlock', { pin }),
  /** Encryption of hidden items: { on, encrypted, waiting, working, error, elsewhere, readOnly }. */
  vault: () => req('GET', '/api/vault'),
  vaultSetup: (pin) => req('POST', '/api/vault/setup', { pin }),
  vaultConfirm: () => req('POST', '/api/vault/confirm'),
  vaultRecover: (key, pin, kind) => req('POST', '/api/vault/recover', { key, pin, kind }),
  relock: () => req('POST', '/api/lock/lock'),

  backups: () => req('GET', '/api/backups'),
  backupServices: () => req('GET', '/api/backups/services'),
  addBackup: (b) => req('POST', '/api/backups', b),
  editBackup: (id, b) => req('PATCH', `/api/backups/${id}`, b),
  removeBackup: (id) => req('DELETE', `/api/backups/${id}`),
  runBackup: (id, passphrase) => req('POST', `/api/backups/${id}/run`, { passphrase }),
  verifyBackup: (id, passphrase) => req('POST', `/api/backups/${id}/verify`, { passphrase }),
  snapshots: (id) => req('GET', `/api/backups/${id}/snapshots`),
  forgetSnapshot: (id, snap) => req('DELETE', `/api/backups/${id}/snapshots/${snap}`),
  restoreBackup: (id, b) => req('POST', `/api/backups/${id}/restore`, b),

  links: () => req('GET', '/api/links'),
  invite: () => req('POST', '/api/links/invite'),
  cancelInvite: () => req('DELETE', '/api/links/invite'),
  join: (url, code) => req('POST', '/api/links/join', { url, code }),
  editLink: (id, p) => req('PATCH', `/api/links/${id}`, p),
  unlink: (id) => req('DELETE', `/api/links/${id}`),
  syncLink: (id) => req('POST', `/api/links/${id}/sync`),

  ai: () => req('GET', '/api/ai'),
  setAi: (on, remove = false) => req('POST', '/api/ai', { on, remove }),
  people: () => req('GET', '/api/people'),
  hiddenPeople: () => req('GET', '/api/people/hidden'),
  patchPerson: (id, p) => req('PATCH', `/api/people/${id}`, p),
  removePerson: (id) => req('DELETE', `/api/people/${id}`),
  notPerson: (id, items) => req('POST', `/api/people/${id}/not`, { items }),
  mergePeople: (into, from) => req('POST', '/api/people/merge', { into, from }),
  unassignFace: (id) => req('POST', `/api/faces/${id}/unassign`),
  itemFaces: (id) => req('GET', `/api/items/${id}/faces`),
  faceUrl: (id, s = 240) => `/api/faces/${id}/thumb?s=${s}`,
  maskUrl: (id, v) => `/api/items/${id}/mask` + (v ? `?v=${String(v).slice(0, 8)}` : ''),

  saveEdit: async (id, { mode, type, details, recipe, blob, name }) => {
    const rj = new TextEncoder().encode(JSON.stringify(recipe || {}));
    const head = new Uint8Array(4);
    new DataView(head.buffer).setUint32(0, rj.length);
    const body = new Blob([head, rj, blob]);
    const r = await fetch(`/api/items/${id}/edit` + qs({ mode, type, details: typeof details === 'number' ? details : details ? 1 : 0, name }), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, d.error || r.statusText, d);
    return d;
  },
  revertEdit: (id) => req('POST', `/api/items/${id}/revert`),
  cutVideo: (id, b) => req('POST', `/api/items/${id}/cut`, b),
  videoMarks: (id) => req('GET', `/api/items/${id}/marks`),
  /** One frame with the marks removed, as a Blob. */
  marksPreview: async (id, marks, t) => {
    const r = await fetch(`/api/items/${id}/marks/preview`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ marks, t }) });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw new ApiError(r.status, d.error || r.statusText, d);
    }
    return r.blob();
  },
  editUpload: async (kind, blob) => {
    const r = await fetch('/api/edits/upload' + qs({ kind }), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body: blob });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, d.error || r.statusText, d);
    return d;
  },

  update: (check = false) => req('GET', '/api/update' + (check ? '?check=1' : '')),
  startUpdate: (version) => req('POST', '/api/update', { version }),
  updateProgress: () => req('GET', '/api/update/progress'),

  thumbUrl: (id, s = 320, v) => `/api/items/${id}/thumb?s=${s}` + (v ? `&v=${String(v).slice(0, 20)}` : ''),
  fileUrl: (id, o = {}) => `/api/items/${id}/file` + qs(o),
  putThumb: async (id, blob) => {
    const r = await fetch(`/api/items/${id}/thumb`, { method: 'POST', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob });
    if (!r.ok) throw new ApiError(r.status, 'could not save the preview');
  },
};
