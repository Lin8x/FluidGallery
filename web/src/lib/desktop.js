// Extras when running inside the desktop or Android app (Tauri). In a browser these are all absent.
const T = typeof window !== 'undefined' ? window.__TAURI__ : undefined;

export const isDesktop = !!T;

/** The Android app: no folder picker that gives a path, and no file manager to show files in. */
export const isAndroid = isDesktop && /Android/i.test(navigator.userAgent);

/** Native folder picker; returns a path, null when cancelled, or undefined when there's none. */
export async function pickFolder(title = 'Add a folder of photos and videos') {
  if (!T?.dialog || isAndroid) return undefined;
  const p = await T.dialog.open({ directory: true, multiple: false, title });
  return typeof p === 'string' ? p : null;
}

/** Whether the file can be shown in the system file manager. */
export const canReveal = isDesktop && !isAndroid;

/** Shows the file in the system file manager. */
export async function revealFile(path) {
  if (!T?.opener || !canReveal) return false;
  await T.opener.revealItemInDir(path);
  return true;
}
