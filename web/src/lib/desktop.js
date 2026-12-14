// Extras when running inside the desktop or Android app (Tauri). In a browser these are all absent.
const T = typeof window !== 'undefined' ? window.__TAURI__ : undefined;

export const isDesktop = !!T;

/** The Android app's own bridge (MainActivity.kt): the share sheet and the folder picker. */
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
