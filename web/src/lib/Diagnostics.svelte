<script>
  // Settings › Library and folders › Diagnostics: what FluidGallery can read on this device, as
  // plain text to copy and send when photos don't show up. Reads only; nothing is sent anywhere.
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { errToast, toast } from './store.svelte.js';
  import { androidDiagnostics } from './desktop.js';

  let text = $state('');
  let busy = $state(false);

  const line = (f) => {
    if (!f.exists) return `  ✗ ${f.path}: ${f.error || 'missing'}`;
    if (f.error) return `  ✗ ${f.path}: ${f.error}`;
    const open = f.open ? `, opening a photo: ${f.open}` : '';
    return `  ✓ ${f.path}: ${f.entries} entries, ${f.dirs} folders, ${f.media} photos/videos${f.entryErrors ? `, ${f.entryErrors} unreadable` : ''}${open}`;
  };

  async function run() {
    busy = true;
    try {
      const a = androidDiagnostics();
      const s = await api.folderDiagnostics();
      const out = [`FluidGallery ${s.version} (${s.os})`];
      if (a) {
        out.push(`Phone: ${a.device}, Android ${a.android} (SDK ${a.sdk}), app targets SDK ${a.targetSdk}`);
        out.push(`Access: ${a.access}, all files: ${a.allFiles}, storage: ${a.storageState} at ${a.storageRoot}`);
        out.push(`Permissions: ${Object.entries(a.permissions || {}).map(([k, v]) => `${k}=${v ? 'yes' : 'no'}`).join(', ')}`);
        const m = a.mediaStore || {};
        out.push(`Android's media index shows: ${m.images} photos, ${m.videos} videos`);
        if (m.imagesFolders?.length) out.push(`  e.g. in ${m.imagesFolders.join(', ')}`);
        if (a.error) out.push(`Error: ${a.error}`);
      }
      out.push('', 'Library folders:', ...(s.library.length ? s.library.map(line) : ['  (none)']));
      out.push('', 'Usual folders:', ...s.usual.map(line));
      out.push('', `Auto-detect found ${s.found.length}:`, ...s.found.slice(0, 30).map((f) => `  ${f.path} (${f.count})`));
      const l = s.lastScan;
      if (l) {
        out.push('', `Last check: ${l.seen} seen, ${l.added} added, ${l.missing} gone, ${l.errors.length} errors`);
        out.push(...l.errors.slice(0, 15).map((e) => `  ${e}`));
      }
      if (a?.log) out.push('', 'App log:', a.log);
      text = out.join('\n');
    } catch (e) {
      errToast(e);
    } finally {
      busy = false;
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied');
    } catch {
      document.getElementById('fg-diag')?.select();
      document.execCommand('copy');
      toast('Copied');
    }
  }
</script>

<div class="dg">
  <div class="dg-act">
    <button class="btn sm" onclick={run} disabled={busy}><Icon name="search" size={16} />{busy ? 'Checking…' : text ? 'Check again' : 'Run diagnostics'}</button>
    {#if text}<button class="btn sm pri" onclick={copy}><Icon name="check" size={16} />Copy</button>{/if}
  </div>
  {#if text}<textarea id="fg-diag" class="inp" readonly rows="14">{text}</textarea>{/if}
</div>

<style>
  .dg { display: grid; gap: 10px; width: 100%; }
  .dg-act { display: flex; gap: 8px; flex-wrap: wrap; }
  textarea { width: 100%; font: 12px/1.45 ui-monospace, monospace; white-space: pre; resize: vertical; }
</style>
