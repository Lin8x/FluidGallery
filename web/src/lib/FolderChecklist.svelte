<script>
  // The library's folders as a checklist, in the welcome tour and Settings › Library and folders.
  // Folders FluidGallery found by itself ("Auto-detect") can be ticked or unticked; folders added
  // by hand show under them. Ticking adds a folder right away, unticking removes it from the
  // library (nothing on disk is deleted). On Android it also asks for "All files access", without
  // which some folders can't be read ("permission denied").
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { confirm, errToast, prompt, refresh, toast } from './store.svelte.js';
  import { isAndroid, pickFolder, androidAccess, androidAllFilesSetting, androidAllowAllFiles } from './desktop.js';
  import { plural } from './fmt.js';

  /** askRemove: confirm before unticking (Settings). onchange: after the folder list changed. */
  let { askRemove = false, onchange = () => {} } = $props();

  let folders = $state([]);
  let found = $state([]);
  let available = $state(true);
  let detecting = $state(false);
  let busy = $state('');
  let access = $state(androidAccess());

  async function load({ quiet = false } = {}) {
    detecting = true;
    access = androidAccess();
    try {
      const [f, d] = await Promise.all([api.folders(), api.detectFolders()]);
      folders = f;
      found = d.folders || [];
      available = d.available !== false;
      onchange(folders);
      if (!quiet && available) toast(found.length ? `Found ${plural(found.length, 'folder')} with photos or videos` : 'No folders with photos or videos found');
    } catch (e) {
      errToast(e);
    } finally {
      detecting = false;
    }
  }
  load({ quiet: true });

  // Back from Android's settings, or access changed: look again.
  $effect(() => {
    const again = () => load({ quiet: true });
    const vis = () => { if (!document.hidden && isAndroid && androidAccess() !== access) again(); };
    addEventListener('fg-access', again);
    addEventListener('fg-scanned', again);
    document.addEventListener('visibilitychange', vis);
    return () => {
      removeEventListener('fg-access', again);
      removeEventListener('fg-scanned', again);
      document.removeEventListener('visibilitychange', vis);
    };
  });

  const foundPaths = $derived(new Set(found.map((f) => f.path)));
  const own = $derived(folders.filter((f) => !foundPaths.has(f)));
  const needAll = $derived(isAndroid && access && access !== 'all');

  async function add(path) {
    busy = path;
    try {
      await api.addFolder(path);
      await load({ quiet: true });
      refresh();
    } catch (e) { errToast(e); } finally { busy = ''; }
  }
  async function remove(path) {
    if (askRemove && !(await confirm('Stop including this folder?', `${path}\n\nIts photos leave the library. Nothing on disk is deleted.`, 'Remove folder', true))) return;
    busy = path;
    try {
      await api.removeFolder(path);
      await load({ quiet: true });
      refresh();
    } catch (e) { errToast(e); } finally { busy = ''; }
  }
  async function toggle(f, box) {
    if (box.checked) return add(f.path);
    box.checked = true; // until it's really removed
    await remove(f.path);
  }

  const PATH_HINT = isAndroid ? 'Full path of a folder on this phone, like /storage/emulated/0/Download' : 'Full path of a folder, like /photos';
  async function addOwn() {
    let p;
    try { p = await pickFolder(undefined, { android: true }); } catch (e) { return errToast(e); }
    if (p === undefined) p = await prompt('Add a folder', '', 'Add', PATH_HINT);
    if (p) add(p);
  }
  async function typePath() {
    const p = await prompt('Add a folder', '', 'Add', PATH_HINT);
    if (p) add(p);
  }
  const countText = (f) => (f.count ? `${plural(f.count, 'photo or video', 'photos and videos')}${f.more ? '+' : ''}` : 'Empty');
</script>

<div class="fc">
  {#if needAll}
    <div class="fc-access">
      <Icon name="info" size={20} />
      <div class="grow">
        <b>{access === 'none' ? 'FluidGallery can’t see your photos yet' : 'FluidGallery can only see some of your photos'}</b>
        <small>{androidAllFilesSetting()
          ? 'Allow access to all files so it can read every folder you pick, like Download or WhatsApp. Without it some folders say “permission denied”. FluidGallery only reads them and never uploads anything.'
          : 'Allow access to photos and videos so it can read your folders.'}</small>
      </div>
      <button class="btn sm pri" onclick={androidAllowAllFiles}>Allow access</button>
    </div>
  {/if}

  {#if found.length}
    <div class="fc-h">Found on this {isAndroid ? 'phone' : 'device'}</div>
    {#each found as f (f.path)}
      <label class="fc-row" class:off={!f.added && !f.within} title={f.within ? `Included with ${f.within}` : f.path}>
        <input type="checkbox" checked={f.added || !!f.within} disabled={!!f.within || busy === f.path} onchange={(e) => toggle(f, e.currentTarget)} />
        <span class="grow"><b>{f.name}</b><small>{f.place} · {f.within ? `included with ${f.within.split(/[\\/]/).pop()}` : countText(f)}</small></span>
      </label>
    {/each}
  {:else if available && !detecting}
    <p class="fc-none muted">{needAll ? 'No photo folders found yet. Allow access above, then they show here.' : 'No folders with photos or videos found. Add yours below.'}</p>
  {/if}

  {#if own.length}
    <div class="fc-h">Your folders</div>
    {#each own as f (f)}
      <label class="fc-row" title={f}>
        <input type="checkbox" checked disabled={busy === f} onchange={(e) => { e.currentTarget.checked = true; remove(f); }} />
        <span class="grow"><b>{f.split(/[\\/]/).filter(Boolean).pop() || f}</b><small>{f}</small></span>
      </label>
    {/each}
  {/if}

  <div class="fc-act">
    <button class="btn sm pri" onclick={addOwn}><Icon name="plus" size={16} />Add a folder</button>
    {#if available}<button class="btn sm ghost" onclick={() => load()} disabled={detecting}><Icon name="search" size={16} />{detecting ? 'Looking…' : 'Auto-detect'}</button>{/if}
    {#if isAndroid}<button class="btn sm ghost" onclick={typePath}>Type a path</button>{/if}
  </div>
</div>

<style>
  .fc { display: grid; gap: 6px; text-align: left; }
  .fc-h { font-size: 12px; font-weight: 600; color: var(--ink2); margin: 8px 2px 2px; text-transform: uppercase; letter-spacing: 0.04em; }
  .fc-row { display: flex; align-items: center; gap: 12px; padding: 9px 12px; border-radius: 10px; background: var(--bg2); cursor: pointer; font-size: 14px; }
  .fc-row input { width: 18px; height: 18px; flex: none; accent-color: var(--acc); }
  .fc-row span { display: grid; min-width: 0; }
  .fc-row b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fc-row small { color: var(--ink2); font-size: 12px; overflow-wrap: anywhere; }
  .fc-row.off b { color: var(--ink2); }
  .fc-access { display: flex; gap: 12px; align-items: flex-start; padding: 12px; border-radius: 12px; background: color-mix(in srgb, var(--acc) 12%, var(--bg)); border: 1px solid color-mix(in srgb, var(--acc) 35%, transparent); flex-wrap: wrap; }
  .fc-access > :global(svg) { color: var(--acc); flex: none; margin-top: 2px; }
  .fc-access .grow { flex: 1 1 200px; display: grid; gap: 2px; }
  .fc-access small { color: var(--ink2); font-size: 12.5px; }
  .fc-none { font-size: 13px; margin: 6px 2px; }
  .fc-act { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .grow { flex: 1; }
</style>
