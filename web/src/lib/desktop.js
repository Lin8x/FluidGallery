// Extras when running inside the desktop or Android app (Tauri). In a browser these are all absent.
const T = typeof window !== 'undefined' ? window.__TAURI__ : undefined;

export const isDesktop = !!T;

/** The Android app's own bridge (GalleryActivity.kt): the share sheet and the folder picker. */
const bridge = () => (typeof window !== 'undefined' ? window.FluidAndroid : undefined);

/** The Android app: no file manager to show files in. */
export const isAndroid = (isDesktop || !!bridge()) && /Android/i.test(navigator.userAgent);

/**
 * Native folder picker; returns a path, null when cancelled, or undefined when there's none.
 * On Android it opens the system folder picker, but only when `android` is set: the app may
 * read photos and videos from any folder there, not write to it, so it fits adding a library
 * folder and not choosing where a backup goes.
 */
export async function pickFolder(title = 'Add a folder of photos and videos', { android = false } = {}) {
  if (isAndroid) return android ? androidPickFolder() : undefined;
  if (!T?.dialog) return undefined;
  const p = await T.dialog.open({ directory: true, multiple: false, title });
  return typeof p === 'string' ? p : null;
}

/** Android's folder picker. Resolves with the folder's path, or null when cancelled. */
function androidPickFolder() {
  const b = bridge();
  if (!b?.pickFolder) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const done = (e) => {
      window.removeEventListener('fg-folder', done);
      const { path, error } = e.detail || {};
      error ? reject(new Error(error)) : resolve(path || null);
    };
    window.addEventListener('fg-folder', done);
    b.pickFolder();
  });
}

/**
 * How much of the phone's storage the Android app may read: 'all', 'media' (photos and videos
 * Android's media index knows), 'partial' (only picked photos) or 'none'. Null elsewhere.
 */
export function androidAccess() {
  const b = bridge();
  return isAndroid && b?.access ? b.access() : null;
}

/** The Android app's half of the folder report (phone, access, Android's photo index), or null. */
export function androidReport() {
  const b = bridge();
  if (!isAndroid || !b?.report) return null;
  try { return JSON.parse(b.report()); } catch (e) { return { error: String(e) }; }
}

/** Whether this phone has Android's "All files access" setting (Android 11 and later). */
export const androidAllFilesSetting = () => !!bridge()?.hasAllFilesSetting?.();

/**
 * "Allow access" on Android: the photos and videos prompt when the app has none (or the app's
 * page in Android's settings once Android stops asking), else the "All files access" page.
 */
export function androidAskAccess() {
  const b = bridge();
  if (b?.askAccess) b.askAccess();
  else b?.allowAllFiles?.();
}

/** Opens Android's "All files access" page for the app (or its storage prompt on older phones). */
export function androidAllowAllFiles() {
  bridge()?.allowAllFiles?.();
}

/**
 * Photos and videos the app was opened with ("Open with", "Edit with", and Share on Android)
 * since the last call: { mode: 'view' | 'edit', add, files: [{ path, token, writable, copy }], error },
 * or null. The page hears `fg-open` when more arrive.
 */
export async function takeOpenedFiles() {
  if (T?.core && !isAndroid) return T.core.invoke('take_opened').catch((e) => (console.error(e), null));
  const s = bridge()?.takeOpened?.();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/**
 * Writes the library's saved file (`url`) back to the other app's file that `token` came
 * from. Resolves once written; rejects with what went wrong.
 */
export function androidSaveBack(token, url) {
  const b = bridge();
  if (!b?.saveBack) return Promise.reject(new Error('not in the Android app'));
  return new Promise((resolve, reject) => {
    const done = (e) => {
      window.removeEventListener('fg-saved-back', done);
      e.detail ? reject(new Error(e.detail)) : resolve();
    };
    window.addEventListener('fg-saved-back', done);
    b.saveBack(token, url);
  });
}

/** Done with what another app opened: back to that app. */
export function androidLeave() {
  bridge()?.leave?.();
}

/**
 * The Android app makes this item's preview with Android's own decoders (videos, HEIC…).
 * Resolves true once the library has it; null outside the Android app.
 */
const waiting = new Map();
export function androidPreview(item) {
  const b = bridge();
  if (!isAndroid || !b?.preview) return null;
  if (!waiting.has(item.id)) {
    waiting.set(item.id, new Promise((resolve) => {
      const done = (e) => {
        if (e.detail?.id !== item.id) return;
        removeEventListener('fg-preview', done);
        waiting.delete(item.id);
        resolve(!!e.detail.ok);
      };
      addEventListener('fg-preview', done);
      b.preview(item.id, item.path, item.kind);
    }));
  }
  return waiting.get(item.id);
}

/** Asks the Android app to make every preview only it can make, in the background. */
export function androidMakePreviews() {
  bridge()?.makePreviews?.();
}

/** Has Android look at the files the library saved or deleted, so other apps see the change. */
export function androidIndexFiles() {
  bridge()?.indexFiles?.();
}

/** Whether the file can be shown in the system file manager. */
export const canReveal = isDesktop && !isAndroid;

/** Shows the file in the system file manager. */
export async function revealFile(path) {
  if (!T?.opener || !canReveal) return false;
  await T.opener.revealItemInDir(path);
  return true;
}

/**
 * Android's share sheet. Android's WebView has no Web Share API, so the app adds its own.
 * `files` is a list of { url, name, mime }, each a file of this library; resolves once the
 * sheet is open. Returns null outside the Android app.
 */
export function androidShare(files) {
  const b = bridge();
  if (!b?.share) return null;
  return new Promise((resolve, reject) => {
    const done = (e) => {
      window.removeEventListener('fg-share', done);
      e.detail ? reject(new Error(e.detail)) : resolve();
    };
    window.addEventListener('fg-share', done);
    b.share(JSON.stringify(files));
  });
}

/**
 * Switches the installed app's icon: the window and dock on Linux and Windows, the home screen
 * on Android. Does nothing in a browser, which has no way to do it.
 */
export async function nativeAppIcon(id) {
  if (isAndroid) bridge()?.setAppIcon?.(id);
  else if (T?.core) await T.core.invoke('set_app_icon', { id });
}
