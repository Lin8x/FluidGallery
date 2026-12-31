<script>
  import Palette from './lib/Palette.svelte';
  import Icon from './lib/Icon.svelte';
  import Gallery from './lib/Gallery.svelte';
  import Viewer from './lib/Viewer.svelte';
  import Dialog from './lib/Dialog.svelte';
  import Toasts from './lib/Toasts.svelte';
  import Lock from './lib/Lock.svelte';
  import HiddenVault from './lib/HiddenVault.svelte';
  import Albums from './views/Albums.svelte';
  import Folders from './views/Folders.svelte';
  import Places from './views/Places.svelte';
  import Cleanup from './views/Cleanup.svelte';
  import Settings from './views/Settings.svelte';
  import Backups from './views/Backups.svelte';
  import Devices from './views/Devices.svelte';
  import People from './views/People.svelte';
  import { api, setLockedHandler, setUnauthorizedHandler } from './lib/api.js';
  import { app, clearSel, go, iconSrc, loadSettings, loadStatus, isOffline, refresh, setOffline, setSetting, toast } from './lib/store.svelte.js';
  import { autoCheck } from './lib/updates.svelte.js';
  import { bytes, plural } from './lib/fmt.js';
  import Onboarding from './lib/Onboarding.svelte';
  import { androidIndexFiles, androidMakePreviews } from './lib/desktop.js';
  import About from './views/About.svelte';
  import Explore from './views/Explore.svelte';
  import { androidLeave, androidSaveBack, takeOpenedFiles } from './lib/desktop.js';
  import { layout } from './lib/layout.svelte.js';

  let ready = $state(false);
  // Finishing or skipping the tour is kept in the library's settings: the desktop and Android
  // apps serve the library on a new port at every launch, and the browser keeps localStorage
  // per port, so a flag kept only there was forgotten and the tour came back each time.
  let onboarded = $state(!!localStorage.getItem('fg-onboarded'));
  // The tour shows on a first start: an empty library when the app opens (the usual photo
  // folders may already be added and still being read).
  let firstStart = $state(false);
  let password = $state('');
  let loginMsg = $state('');
  let drawer = $state(false);
  let q = $state(app.route.params.q || '');

  setUnauthorizedHandler(() => app.status && (app.status = { ...app.status, signedIn: false }));

  (async () => {
    await loadStatus();
    if (app.status?.signedIn) await loadSettings();
    const done = app.settings?.onboarded;
    if (done === true || done === 'true') onboarded = true;
    firstStart = app.status?.stats?.items === 0 || sessionStorage.getItem('fg-replay') === '1';
    ready = true;
  })();

  // Previews only Android can make (videos, HEIC): start on them once the app is open.
  $effect(() => {
    if (ready && app.status?.signedIn) setTimeout(() => { androidMakePreviews(); androidIndexFiles(); }, 1500);
  });

  // Once a day while open, look for a new version (About and updates).
  $effect(() => {
    if (!ready || !app.status?.signedIn) return;
    const t = setTimeout(autoCheck, 5000);
    return () => clearTimeout(t);
  });

  // Keep status fresh while scanning, and show photos as they're found instead of only after a
  // reload: when the count changed, refresh the views (at most every few seconds), and once more
  // when the scan ends.
  let shownCount = -1;
  let lastRefresh = 0;
  $effect(() => {
    if (!app.status?.scanning) return;
    const t = setInterval(async () => {
      await loadStatus();
      const n = app.status?.stats?.items ?? 0;
      const over = !app.status?.scanning;
      if ((n !== shownCount && Date.now() - lastRefresh > 4000) || over) {
        shownCount = n;
        lastRefresh = Date.now();
        refresh();
        androidMakePreviews();
      }
    }, 2000);
    return () => clearInterval(t);
  });

  // New photos appear as soon as the library has them, like a phone's gallery: the server
  // watches the folders (Android: its media index) and answers this as soon as anything
  // changed. A hidden page updates when it's shown again.
  let stale = false;
  function libraryChanged() {
    if (document.hidden) { stale = true; return; }
    stale = false;
    refresh();
    androidMakePreviews();
  }
  const live = $derived(ready && !!app.status?.signedIn && !app.status?.appLocked);
  $effect(() => {
    if (!live) return;
    const stop = new AbortController();
    let waiting = null; // the request now waiting for a change
    (async () => {
      let gen = null;
      let fails = 0;
      while (!stop.signal.aborted) {
        waiting = new AbortController();
        const one = waiting;
        try {
          const r = await api.changes(gen, one.signal);
          if (gen !== null && r.gen !== gen) libraryChanged();
          gen = r.gen;
          fails = 0;
        } catch {
          if (stop.signal.aborted) return;
          // Cut short on purpose (back in the app): ask again at once.
          if (one.signal.aborted) continue;
          fails++;
          await new Promise((ok) => setTimeout(ok, Math.min(5000, 500 * fails)));
        }
      }
    })();
    // Back in the app: a phone may have paused the app (and its waiting request) while it was
    // away, so ask again right away rather than trust that one.
    const shown = () => {
      if (document.hidden) return;
      if (stale) libraryChanged();
      waiting?.abort();
    };
    document.addEventListener('visibilitychange', shown);
    addEventListener('focus', shown);
    return () => {
      stop.abort();
      waiting?.abort();
      document.removeEventListener('visibilitychange', shown);
      removeEventListener('focus', shown);
    };
  });

  async function login(e) {
    e.preventDefault();
    try {
      await api.login(password);
      password = '';
      await loadStatus();
      await loadSettings();
    } catch (err) {
      loginMsg = err.message;
    }
  }

  // Grouped as in the approved mockup. A string starts a group.
  const NAV = [
    ['library', 'Library', 'photos'],
    ['search', 'Search', 'search'],
    ['albums', 'Albums', 'album'],
    ['folders', 'Folders', 'folder'],
    ['favorites', 'Favorites', 'heart'],
    ['videos', 'Videos', 'film'],
    'Collections',
    ['people', 'People', 'people'],
    ['places', 'Places', 'pin'],
    ['cleanup', 'Clean up', 'similar'],
    'Private',
    ['hidden', 'Hidden', 'eyeoff'],
    ['trash', 'Recently deleted', 'trash'],
    ['missing', 'Saved previews', 'cloud'],
    'Tools',
    ['backups', 'Backup and free up space', 'cloudok'],
    ['devices', 'Devices and transfer', 'devices'],
    ['settings', 'Settings', 'gear'],
    ['about', 'About and updates', 'info'],
  ];
  const TABS = [['library', 'Library', 'photos'], ['albums', 'Albums', 'album'], ['search', 'Search', 'search'], ['backups', 'Backup', 'cloudok']];
  const TITLES = Object.fromEntries(NAV.filter((n) => typeof n !== 'string').map(([k, l]) => [k, l]));
  const SELECTABLE = new Set(['library', 'favorites', 'videos', 'missing', 'trash', 'hidden', 'search', 'albums', 'folders', 'people', 'places']);
  const shown = (k) => (k !== 'people' || app.status?.ai) && (k !== 'missing' || counts.missing);
  const r = $derived(app.route);
  const stats = $derived(app.status?.stats || {});
  const counts = $derived({ library: stats.items, favorites: stats.favorites, videos: stats.videos, albums: stats.albums, trash: stats.trash, missing: stats.missing });
  const sub = $derived(r.name === 'library' && stats.items ? `${plural(stats.items, 'item')}${stats.bytes ? ` · ${bytes(stats.bytes)}` : ''}` : '');
  const onboard = $derived(!onboarded && app.status?.signedIn && firstStart && !opened);

  function search(e) {
    e.preventDefault();
    go(q.trim() ? `search?q=${encodeURIComponent(q.trim())}` : 'search');
  }
  $effect(() => {
    if (r.name === 'search') q = r.params.q || '';
  });
  const canLock = $derived(!!app.status?.appLock || (app.status?.lockSet && app.unlocked));
  async function lockNow() {
    if (app.status?.appLock) return lockApp();
    await api.relock().catch(() => {});
    app.unlocked = false;
    toast('Hidden items locked');
    loadStatus();
  }
  // App lock: the whole app behind the PIN.
  async function lockApp() {
    await api.appLock().catch(() => {});
    app.viewer = null;
    app.editor = null;
    clearSel();
    showLock = true; // with "always open in decoy mode" the server alone wouldn't lock
    await loadStatus();
  }
  let showLock = $state(false);
  let hiddenPin = $state(''); // just typed, so setting up encryption doesn't ask again
  async function afterUnlock() {
    showLock = false;
    await loadStatus();
    await loadSettings();
    refresh();
  }
  setLockedHandler(() => {
    if (app.status && !app.status.appLocked) app.status = { ...app.status, appLocked: true };
  });
  // The Android app scanned again after it was allowed to read the phone's files.
  $effect(() => {
    const done = () => refresh();
    addEventListener('fg-scanned', done);
    return () => removeEventListener('fg-scanned', done);
  });
  // Photos and videos opened with FluidGallery from a file manager or another app ("Open with",
  // "Edit with", and Share on Android) open in the viewer, or straight in the editor for "Edit with". Saving an edit over
  // a file the other app let us change writes it back to that app too. When the viewer closes,
  // or the editor for "Edit with", an Android phone goes back to the other app.
  // They aren't added to the library, except by Share: when they close, the library lets go of
  // them again (unless they were edited, hidden, made a favorite or put in an album).
  let opened = $state.raw(null); // { mode, ids, tokens: Map<item id, file>, back: Set<item id>, saving }
  async function closeOpened(o) {
    await o.saving?.catch(() => {}); // an edit still being written back is read from the library's file
    try {
      await api.openDone(o.ids, [...o.back]);
    } catch { /* locked: the next start does it */ }
    refresh();
  }
  async function takeOpened() {
    const o = await takeOpenedFiles();
    if (!o) return;
    if (o.error) errToast(new Error(o.error));
    const items = [];
    const tokens = new Map();
    for (const f of o.files || []) {
      try {
        const r = await api.openPath(f.path, !!o.add);
        items.push(r.item);
        tokens.set(r.item.id, f);
        if (f.copy && !f.writable) app.copyOnly.add(r.item.id);
      } catch (e) { errToast(e); }
    }
    if (!items.length) return;
    if (opened) {
      // Opened again while it was still showing: that item is in use.
      const now = new Set(items.map((i) => i.id));
      closeOpened({ ...opened, ids: opened.ids.filter((id) => !now.has(id)) });
    }
    app.editor = null;
    clearSel();
    opened = { mode: o.mode, ids: items.map((i) => i.id), tokens, back: new Set(), saving: null };
    app.viewer = { items, index: 0, mode: 'normal', edit: o.mode === 'edit', onEdited };
    refresh();
  }
  async function onEdited(src, item, copy) {
    const o = opened;
    if (!o) return;
    const f = o.tokens.get(src.id);
    if (item && f) {
      o.tokens.set(item.id, f);
      if (!copy && f.writable) {
        try {
          o.saving = androidSaveBack(f.token, `/api/items/${item.id}/file`).then(() => o.back.add(item.id));
          await o.saving;
        } catch (e) {
          o.saving = null;
          o.back.delete(item.id); // the library's is the only one with this edit
          errToast(new Error(`Saved in FluidGallery, but not in the other app: ${e.message}`));
        }
      } else if (!copy && f.copy) {
        toast('Saved in FluidGallery. The other app didn’t allow changing its file.');
      }
    }
    if (o.mode === 'edit' && opened === o) app.viewer = null;
  }
  $effect(() => {
    if (!ready || !app.status?.signedIn || app.status?.appLocked || showLock) return;
    takeOpened();
    addEventListener('fg-open', takeOpened);
    return () => removeEventListener('fg-open', takeOpened);
  });
  $effect(() => {
    if (opened && !app.viewer && !app.editor) {
      closeOpened(opened);
      opened = null;
      androidLeave();
    }
  });
  // Android's back button and back gesture (GalleryActivity asks this first): close what's on top,
  // the way a phone app does, before going back a page or leaving the app. Answers true when
  // something was closed.
  function back() {
    if (app.dialog) {
      app.dialog.resolve(app.dialog.buttons?.[0]?.value ?? null);
      return true;
    }
    if (pal) { pal = null; return true; }
    // The editors and the viewer close themselves on Escape (the editors ask about unsaved
    // changes first). In the welcome tour, back is the previous step.
    const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    if (app.editor || app.viewer) { key('Escape'); return true; }
    if (ready && onboard) { key('ArrowLeft'); return true; }
    if (drawer) { drawer = false; return true; }
    if (app.selecting) { clearSel(); return true; }
    return false;
  }
  $effect(() => {
    window.fgBack = back;
    return () => { delete window.fgBack; };
  });
  // Lock again after being away for the chosen time.
  let away = 0;
  $effect(() => {
    const vis = async () => {
      if (!app.status?.appLock) return;
      if (document.hidden) { away = Date.now(); return; }
      const after = Number((await api.appState().catch(() => null))?.after ?? 60);
      if (away && after >= 0 && Date.now() - away >= after * 1000) lockApp();
      away = 0;
    };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  });
  // The drawer belongs to the phone layout; when the window grows into the rail or the sidebar,
  // every item is on screen already.
  $effect(() => {
    if (layout.nav !== 'tabs') drawer = false;
  });
  // Short windows: the top bar slides away while scrolling down through photos and comes back
  // on the way up, so the content keeps most of the height. Tall windows keep it in place.
  let tuck = $state(false);
  let topH = $state(52);
  let lastTop = 0;
  function onScroll(e) {
    const y = e.currentTarget.scrollTop;
    if (layout.hc === 'tall' || y < 40) tuck = false;
    else if (y > lastTop + 6) tuck = true;
    else if (y < lastTop - 6) tuck = false;
    lastTop = y;
  }
  $effect(() => {
    if (layout.hc === 'tall') tuck = false;
  });
  // Pages that are mostly text stay at a readable width on very wide windows; the photo grids
  // use the room for more columns instead.
  const DOC = new Set(['settings', 'backups', 'devices', 'about', 'cleanup']);
  function navTo(k) {
    drawer = false;
    go(k);
  }
  let pal = $state(null); // 'palette' | 'keys'
  const commands = $derived([
    ...NAV.filter((n) => typeof n !== 'string' && shown(n[0])).map((n) => ({ label: `Go to ${n[1]}`, icon: n[2], run: () => go(n[0]) })),
    ...(canLock ? [{ label: 'Lock now', icon: 'lock', key: 'Ctrl L', run: lockNow }] : []),
    { label: isOffline() ? 'Turn offline mode off' : 'Turn offline mode on', icon: 'plane', run: () => setOffline(!isOffline()) },
    { label: 'Select photos', icon: 'check', key: 'S', run: () => { if (!SELECTABLE.has(r.name)) go('library'); app.selecting = true; } },
    { label: 'Search', icon: 'search', key: '/', run: () => document.getElementById('q')?.focus() },
    { label: 'New album', icon: 'album', run: () => go('albums') },
    { label: 'Check for updates', icon: 'update', run: () => go('about') },
    { label: 'Themes and colors', icon: 'palette', run: () => go('settings/appearance') },
    { label: 'Text size and motion', icon: 'text', run: () => go('settings/appearance') },
    { label: 'Privacy and PIN', icon: 'shield', run: () => go('settings/privacy') },
    { label: 'Library folders', icon: 'folder', run: () => go('settings/library') },
    { label: 'Export, import or reset settings', icon: 'gear', run: () => go('settings') },
    { label: 'Link a device', icon: 'qr', run: () => go('devices') },
    { label: 'Free up space', icon: 'cloudok', run: () => go('backups') },
    { label: 'Keyboard shortcuts', icon: 'kbd', key: '?', run: () => (pal = 'keys') },
  ]);
  function globalKey(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k' && !app.editor) {
      e.preventDefault();
      pal = pal ? null : 'palette';
      return;
    }
    if (mod && e.key.toLowerCase() === 'l' && canLock && app.viewer?.mode !== 'guest') {
      e.preventDefault();
      lockNow();
      return;
    }
    if (pal || e.target.closest('input,textarea,select') || app.viewer || app.dialog) return;
    if (e.key === '?') {
      pal = 'keys';
      return;
    }
    if (e.key === 's' && !e.ctrlKey && !e.metaKey && SELECTABLE.has(r.name)) app.selecting ? clearSel() : (app.selecting = true);
    if (e.key === '/') {
      e.preventDefault();
      document.getElementById('q')?.focus();
    }
  }
</script>

<svelte:window onkeydown={globalKey} />
{#if pal}<Palette mode={pal} {commands} onclose={() => (pal = null)} />{/if}

{#if !ready}
  <div class="boot"><span class="spin"></span></div>
{:else if app.status?.error}
  <div class="boot"><div class="empty"><Icon name="cloud" size={36} /><h3>Can’t reach your library</h3><p>{app.status.error}</p><button class="btn" onclick={() => location.reload()}>Try again</button></div></div>
{:else if app.status?.appLocked || showLock}
  <div class="boot"><Lock mode="app" onDone={afterUnlock} /></div>
{:else if !app.status?.signedIn}
  <form class="login" onsubmit={login}>
    <img src={iconSrc()} alt="" width="56" height="56" />
    <h1>FluidGallery</h1>
    <p class="muted">Sign in to your library</p>
    <input class="inp" type="password" autocomplete="current-password" placeholder="Password" bind:value={password} aria-label="Password" />
    {#if loginMsg}<p class="lkmsg" role="alert">{loginMsg}</p>{/if}
    <button class="btn pri" type="submit">Sign in</button>
  </form>
{:else}
  <div class="shell" class:tuck style:--toph="{topH}px">
    <nav class="side" class:open={drawer} aria-label="Main">
      <div class="brand"><img src={iconSrc(32)} alt="" width="32" height="32" /> <span>FluidGallery</span></div>
      <div class="nav">
        {#each NAV as n}
          {#if typeof n === 'string'}<h4>{n}</h4>
          {:else if shown(n[0])}
            <a href="#/{n[0]}" class:on={r.name === n[0]} onclick={() => (drawer = false)} title={layout.nav === 'rail' ? n[1] : undefined}><Icon name={n[2]} /><span>{n[1]}</span>{#if counts[n[0]]}<span class="n">{counts[n[0]].toLocaleString()}</span>{/if}</a>
          {/if}
        {/each}
      </div>
      {#if app.status?.scanning}
        <div class="scan-pill" title="Checking folders"><span class="spin sm"></span> <span>Checking folders</span><span class="rail-hide">{app.status.lastScan ? ` · ${plural(app.status.lastScan.seen, 'file')}` : '…'}</span></div>
      {/if}
      <button class="offline-pill" class:on={isOffline()} title={isOffline() ? 'Offline mode is on' : 'Offline mode'} onclick={() => setOffline(!isOffline())} aria-pressed={isOffline()}><Icon name="plane" /><span><b>{isOffline() ? 'Offline mode is on' : 'Offline mode'}</b><br /><small class="muted">{isOffline() ? 'No network at all' : 'Kill switch: block all network'}</small></span><i class="sw-dot" class:on={isOffline()}></i></button>
      {#if canLock}
        <button class="offline-pill" onclick={lockNow} title="Lock now"><Icon name="lock" /><span><b>Lock now</b><br /><small class="muted">{app.status?.appLock ? 'Ctrl+L' : 'Locks Hidden again'}</small></span></button>
      {/if}
    </nav>
    {#if drawer}<button class="drawer-scrim" aria-label="Close menu" onclick={() => (drawer = false)}></button>{/if}

    <header class="top" bind:clientHeight={topH}>
      <button class="ib menu" onclick={() => (drawer = !drawer)} aria-label="Menu"><Icon name="menu" /></button>
      <h1>{r.name === 'search' && r.params.q ? `“${r.params.q}”` : TITLES[r.name] || 'Library'}</h1>
      {#if sub}<span class="sub">{sub}</span>{/if}
      <span class="grow"></span>
      <form class="search" onsubmit={search} role="search">
        <Icon name="search" size={18} />
        <input id="q" bind:value={q} placeholder="Search names, cameras, lenses, folders…" aria-label="Search" />
      </form>
      <button class="ib hide-sm" onclick={() => (pal = 'palette')} title="Command palette (Ctrl+K)" aria-label="Command palette"><Icon name="kbd" /></button>
      {#if SELECTABLE.has(r.name)}
        <button class="ib" class:on={app.selecting} onclick={() => (app.selecting ? clearSel() : (app.selecting = true))} title="Select (S)" aria-label="Select" aria-pressed={app.selecting}><Icon name="check" /></button>
      {/if}
    </header>

    <main onscroll={onScroll}>
      <div class="pad" class:doc={DOC.has(r.name)}>
        {#if isOffline()}
          <div class="offbanner" role="status"><Icon name="plane" /><span><b>Offline mode is on.</b> FluidGallery won’t touch the network: no backups to other places, sync, sharing links or update checks.</span><button class="btn sm" onclick={() => setOffline(false)}>Turn off</button></div>
        {/if}
        {#if r.name === 'library'}
          <Gallery filter={{}} memories empty="Your library is empty" emptyHint={app.status?.folders?.length ? (app.status?.scanning ? 'Looking through your folders…' : 'No photos or videos found in your folders yet. You can add more in Settings → Library and folders.') : 'Add a folder in Settings → Library and folders to get started.'} />
        {:else if r.name === 'favorites'}
          <Gallery filter={{ view: 'favorites' }} scales={false} empty="No favorites yet" emptyHint="Tap the heart on a photo to keep it here." />
        {:else if r.name === 'videos'}
          <Gallery filter={{ view: 'videos' }} scales={false} empty="No videos yet" />
        {:else if r.name === 'missing'}
          <p class="lead">These originals aren’t on this device any more. Their saved previews are kept so you can still see what they were.</p>
          <Gallery filter={{ view: 'missing' }} scales={false} empty="Every original is here" />
        {:else if r.name === 'search'}
          {#if r.params.q}
            <Gallery filter={{ q: r.params.q }} scales={false} empty="Nothing matches" emptyHint="Try a file name, a camera, a lens or a folder." />
          {:else}
            <Explore />
          {/if}
        {:else if r.name === 'albums'}
          <Albums id={r.id} />
        {:else if r.name === 'folders'}
          <Folders path={r.params.path || ''} />
        {:else if r.name === 'people'}
          <People id={r.id} />
        {:else if r.name === 'places'}
          <Places id={r.id} />
        {:else if r.name === 'cleanup'}
          <Cleanup id={r.id} />
        {:else if r.name === 'trash'}
          <p class="lead">Items here are deleted for good after {Number(app.settings.trash_days ?? 30) || 'no set number of'} days.</p>
          <Gallery filter={{ view: 'trash' }} mode="trash" scales={false} empty="Nothing in Recently deleted" />
        {:else if r.name === 'hidden'}
          {#if app.status?.lockSet && !app.unlocked}
            <Lock onDone={(pin) => (hiddenPin = pin)} />
          {:else}
            <HiddenVault bind:pin={hiddenPin} />
            <Gallery filter={{ view: 'hidden' }} mode="hidden" scales={false} empty="Nothing hidden" emptyHint="Select photos and choose Hide to keep them out of the way.">
              {#snippet locked()}<Lock onDone={(pin) => (hiddenPin = pin)} />{/snippet}
            </Gallery>
          {/if}
        {:else if r.name === 'devices'}
          <Devices />
        {:else if r.name === 'backups'}
          <Backups />
        {:else if r.name === 'settings'}
          <Settings sub={r.id} />
        {:else if r.name === 'about'}
          <About />
        {:else}
          <div class="empty"><h3>Page not found</h3><button class="btn" onclick={() => go('library')}>Go to Library</button></div>
        {/if}
      </div>
    </main>

    <nav class="tabs" aria-label="Main">
      {#each TABS as [k, l, i]}
        <button class:on={r.name === k} onclick={() => navTo(k)}><Icon name={i} /><span>{l}</span></button>
      {/each}
      <button class:on={drawer} onclick={() => (drawer = !drawer)}><Icon name="menu" /><span>More</span></button>
    </nav>
  </div>
  {#if app.viewer}<Viewer />{/if}
  {#if app.editor}
    <!-- Loaded only when someone edits, to keep the first load small. -->
    {#await app.editor.item.kind === 'video' ? import('./lib/VideoEditor.svelte') : import('./lib/Editor.svelte') then M}<M.default />{/await}
  {/if}
{/if}
{#if ready && onboard}<Onboarding onDone={() => { localStorage.setItem('fg-onboarded', '1'); sessionStorage.removeItem('fg-replay'); onboarded = true; setSetting('onboarded', true); }} />{/if}
<Dialog />
<Toasts />
