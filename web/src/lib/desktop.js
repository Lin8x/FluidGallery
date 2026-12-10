// Extras when running inside the desktop app (Tauri). In a browser these are all absent.
const T = typeof window !== 'undefined' ? window.__TAURI__ : undefined;

export const isDesktop = !!T;

/** Native folder picker; returns a path or null. */
export async function pickFolder(title = 'Add a folder of photos and videos') {
  if (!T?.dialog) return undefined;
  const p = await T.dialog.open({ directory: true, multiple: false, title });
  return typeof p === 'string' ? p : null;
}

/** Shows the file in the system file manager. */
export async function revealFile(path) {
  if (!T?.opener) return false;
  await T.opener.revealItemInDir(path);
  return true;
}
