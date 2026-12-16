<script>
  // The library's folders as a checklist, in the welcome tour and Settings › Library and folders.
  // Folders FluidGallery found by itself ("Auto-detect") can be ticked or unticked; folders added
  // by hand show under them. Ticking adds a folder right away, unticking removes it from the
  // library (nothing on disk is deleted). On Android it says when the app can't read photos yet,
  // and offers "All files access" only when some files really couldn't be read.
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, confirm, errToast, prompt, refresh, toast } from './store.svelte.js';
  import { isAndroid, pickFolder, androidAccess, androidAllFilesSetting, androidAllowAllFiles, androidAskAccess, androidReport } from './desktop.js';
  import { plural } from './fmt.js';

  /** askRemove: confirm before unticking (Settings). onchange: after the folder list changed. */
  let { askRemove = false, onchange = () => {} } = $props();

  let folders = $state([]);
  let found = $state([]);
  let available = $state(true);
  let detecting = $state(false);
  let looked = $state(false);
  let busy = $state('');
  let access = $state(androidAccess());

  const sep = /[\\/]/;
  const inside = (p, dir) => p !== dir && p.startsWith(dir.replace(/[\\/]+$/, '')) && sep.test(p[dir.replace(/[\\/]+$/, '').length] || '');

  /** Looks for photo folders on the device (a walk over storage: only when asked or needed). */
  async function detect({ quiet = true } = {}) {
    if (detecting) return;
    detecting = true;
    try {
      const d = await api.detectFolders();
      found = d.folders || [];
      available = d.available !== false;
      if (!quiet && available) toast(found.length ? `Found ${plural(found.length, 'folder')} with photos or videos` : 'No folders with photos or videos found');
    } catch (e) {
      errToast(e);
    } finally {
      detecting = false;
      looked = true;
    }
  }
  /** The library's folders only: quick, after every tick and untick. */
  async function loadFolders() {
    try {
      folders = await api.folders();
      onchange(folders);
    } catch (e) { errToast(e); }
  }
  loadFolders();
  detect();

  // Android tells nothing when access changes in its settings, and the page may not hear that
  // the app went away and came back, so look every couple of seconds (one quick call).
  $effect(() => {
    if (!isAndroid) return;
    const t = setInterval(() => {
      const now = androidAccess();
      if (now !== access) {
        access = now;
        loadFolders();
        detect();
      }
    }, 1500);
    const again = () => { loadFolders(); detect(); };
    addEventListener('fg-access', again);
    return () => { clearInterval(t); removeEventListener('fg-access', again); };
  });

  // Whether each found folder is in the library, or inside one that is, from the folder list.
  const rows = $derived(found.map((f) => {
    const within = folders.find((h) => inside(f.path, h));
    return { ...f, added: folders.includes(f.path), within: within || null };
  }));
  const foundPaths = $derived(new Set(found.map((f) => f.path)));
  const own = $derived(folders.filter((f) => !foundPaths.has(f)));
  // Files the last check couldn't read because Android said no.
  const denied = $derived((app.status?.lastScan?.errors || []).filter((e) => /isn.t allowed|permission denied|os error 13/i.test(e)).length);
  const banner = $derived(!isAndroid || !access ? null
    : access === 'none' ? { t: 'FluidGallery can’t see your photos yet', d: 'Allow access to photos and videos so it can show your folders. It only reads them and never uploads anything.', b: 'Allow access', go: androidAskAccess }
    : access === 'partial' ? { t: 'FluidGallery can only see the photos you picked', d: 'Allow access to all photos and videos so it can show your whole folders.', b: 'Allow all photos', go: androidAskAccess }
    : access === 'media' && denied && androidAllFilesSetting() ? { t: `Android didn’t let FluidGallery read ${plural(denied, 'file')}`, d: 'Some files aren’t in Android’s list of photos, so they need “All files access”. FluidGallery only reads them and never uploads anything.', b: 'Allow all files', go: androidAllowAllFiles }
    : null);

  async function add(path) {
    busy = path;
    try {
      await api.addFolder(path);
      await loadFolders();
      refresh();
    } catch (e) { errToast(e); } finally { busy = ''; }
  }
  async function remove(path) {
    if (askRemove && !(await confirm('Stop including this folder?', `${path}\n\nIts photos leave the library. Nothing on disk is deleted.`, 'Remove folder', true))) return;
    busy = path;
    try {
      await api.removeFolder(path);
      await loadFolders();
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
  // "Copy a report": what the app can and can't read, for when photos don't show up. Folder
  // paths and counts only. Copied, and shown so it can be copied by hand where copying fails.
  let report = $state('');
  let reporting = $state(false);
  async function makeReport() {
    reporting = true;
    try {
      const r = { when: new Date().toISOString(), device: androidReport() ?? navigator.userAgent, server: await api.folderReport() };
      report = 'FluidGallery folder report\n' + JSON.stringify(r, null, 1);
      try {
        await navigator.clipboard.writeText(report);
        toast('Report copied. Paste it in a message to send it.');
      } catch {
        toast('Copy the report below and paste it in a message.');
      }
    } catch (e) { errToast(e); } finally { reporting = false; }
  }

  const countText = (f) => (f.count ? `${plural(f.count, 'photo or video', 'photos and videos')}${f.more ? '+' : ''}` : 'Empty');
  const last = (p) => p.split(sep).filter(Boolean).pop() || p;
</script>

<div class="fc">
  {#if banner}
    <div class="fc-access">
      <Icon name="info" size={20} />
      <div class="grow"><b>{banner.t}</b><small>{banner.d}</small></div>
      <button class="btn sm pri" onclick={banner.go}>{banner.b}</button>
    </div>
  {/if}

  {#if rows.length}
    <div class="fc-h">Found on this {isAndroid ? 'phone' : 'device'}</div>
    {#each rows as f (f.path)}
      <label class="fc-row" class:off={!f.added && !f.within} title={f.within ? `Included with ${f.within}` : f.path}>
        <input type="checkbox" checked={f.added || !!f.within} disabled={!!f.within || busy === f.path} onchange={(e) => toggle(f, e.currentTarget)} />
        <span class="grow"><b>{f.name}</b><small>{f.place} · {f.within ? `included with ${last(f.within)}` : countText(f)}</small></span>
      </label>
    {/each}
  {:else if !looked}
    <p class="fc-none muted">Looking for folders with photos and videos…</p>
  {:else if available}
    <p class="fc-none muted">{access === 'none' || access === 'partial' ? 'Folders with photos show here once FluidGallery may read them.' : 'No folders with photos or videos found. Add yours below.'}</p>
  {/if}

  {#if own.length}
    <div class="fc-h">Your folders</div>
    {#each own as f (f)}
      <label class="fc-row" title={f}>
        <input type="checkbox" checked disabled={busy === f} onchange={(e) => { e.currentTarget.checked = true; remove(f); }} />
        <span class="grow"><b>{last(f)}</b><small>{f}</small></span>
      </label>
    {/each}
  {/if}

  <div class="fc-act">
    <button class="btn sm pri" onclick={addOwn}><Icon name="plus" size={16} />Add a folder</button>
    {#if available}<button class="btn sm ghost" onclick={() => detect({ quiet: false })} disabled={detecting}><Icon name="search" size={16} />{detecting ? 'Looking…' : 'Auto-detect'}</button>{/if}
    {#if isAndroid}<button class="btn sm ghost" onclick={typePath}>Type a path</button>{/if}
    <button class="btn sm ghost" onclick={makeReport} disabled={reporting}><Icon name="copy" size={16} />{reporting ? 'Checking…' : 'Copy a report'}</button>
  </div>
  {#if report}
    <textarea class="fc-report" readonly rows="8" onfocus={(e) => e.currentTarget.select()}>{report}</textarea>
  {/if}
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
  .fc-report { width: 100%; box-sizing: border-box; font: 11px/1.4 ui-monospace, monospace; padding: 8px; border-radius: 8px; border: 1px solid var(--line, #8884); background: var(--bg2); color: var(--ink); resize: vertical; }
  .grow { flex: 1; }
</style>
