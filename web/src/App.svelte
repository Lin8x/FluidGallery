<script>
  import Icon from './lib/Icon.svelte';
  import Gallery from './lib/Gallery.svelte';
  import Viewer from './lib/Viewer.svelte';
  import Dialog from './lib/Dialog.svelte';
  import Toasts from './lib/Toasts.svelte';
  import Lock from './lib/Lock.svelte';
  import Albums from './views/Albums.svelte';
  import Places from './views/Places.svelte';
  import Cleanup from './views/Cleanup.svelte';
  import Settings from './views/Settings.svelte';
  import Backups from './views/Backups.svelte';
  import Devices from './views/Devices.svelte';
  import People from './views/People.svelte';
  import { api, setUnauthorizedHandler } from './lib/api.js';
  import { app, clearSel, go, loadSettings, loadStatus, toast } from './lib/store.svelte.js';
  import { autoCheck } from './lib/updates.svelte.js';
  import { bytes, plural } from './lib/fmt.js';
  import Onboarding from './lib/Onboarding.svelte';
  import About from './views/About.svelte';
  import Explore from './views/Explore.svelte';

  let ready = $state(false);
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
    firstStart = app.status?.stats?.items === 0 || sessionStorage.getItem('fg-replay') === '1';
    ready = true;
  })();

  // Once a day while open, look for a new version (About and updates).
  $effect(() => {
    if (!ready || !app.status?.signedIn) return;
    const t = setTimeout(autoCheck, 5000);
    return () => clearTimeout(t);
  });

  // Keep status fresh while scanning.
  $effect(() => {
    if (!app.status?.scanning) return;
    const t = setInterval(loadStatus, 2000);
    return () => clearInterval(t);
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
  const SELECTABLE = new Set(['library', 'favorites', 'videos', 'missing', 'trash', 'hidden', 'search', 'albums', 'people', 'places']);
  const shown = (k) => (k !== 'people' || app.status?.ai) && (k !== 'missing' || counts.missing);
  const r = $derived(app.route);
  const stats = $derived(app.status?.stats || {});
  const counts = $derived({ library: stats.items, favorites: stats.favorites, videos: stats.videos, albums: stats.albums, trash: stats.trash, missing: stats.missing });
  const sub = $derived(r.name === 'library' && stats.items ? `${plural(stats.items, 'item')}${stats.bytes ? ` · ${bytes(stats.bytes)}` : ''}` : '');
  const onboard = $derived(!onboarded && app.status?.signedIn && firstStart);

  function search(e) {
    e.preventDefault();
    go(q.trim() ? `search?q=${encodeURIComponent(q.trim())}` : 'search');
  }
  $effect(() => {
    if (r.name === 'search') q = r.params.q || '';
  });
  async function lockNow() {
    await api.relock().catch(() => {});
    app.unlocked = false;
    toast('Hidden items locked');
    loadStatus();
  }
  function navTo(k) {
    drawer = false;
    go(k);
  }
  function globalKey(e) {
    if (e.target.closest('input,textarea,select') || app.viewer || app.dialog) return;
    if (e.key === 's' && !e.ctrlKey && !e.metaKey && SELECTABLE.has(r.name)) app.selecting ? clearSel() : (app.selecting = true);
    if (e.key === '/') {
      e.preventDefault();
      document.getElementById('q')?.focus();
    }
  }
</script>

<svelte:window onkeydown={globalKey} />

{#if !ready}
  <div class="boot"><span class="spin"></span></div>
{:else if app.status?.error}
  <div class="boot"><div class="empty"><Icon name="cloud" size={36} /><h3>Can’t reach your library</h3><p>{app.status.error}</p><button class="btn" onclick={() => location.reload()}>Try again</button></div></div>
{:else if !app.status?.signedIn}
  <form class="login" onsubmit={login}>
    <img src="/icon.svg" alt="" width="56" height="56" />
    <h1>FluidGallery</h1>
    <p class="muted">Sign in to your library</p>
    <input class="inp" type="password" autocomplete="current-password" placeholder="Password" bind:value={password} aria-label="Password" />
    {#if loginMsg}<p class="lkmsg" role="alert">{loginMsg}</p>{/if}
    <button class="btn pri" type="submit">Sign in</button>
  </form>
{:else}
  <div class="shell">
    <nav class="side" class:open={drawer} aria-label="Main">
      <div class="brand"><img src="/icon.svg" alt="" width="32" height="32" /> FluidGallery</div>
      <div class="nav">
        {#each NAV as n}
          {#if typeof n === 'string'}<h4>{n}</h4>
          {:else if shown(n[0])}
            <a href="#/{n[0]}" class:on={r.name === n[0]} onclick={() => (drawer = false)}><Icon name={n[2]} /><span>{n[1]}</span>{#if counts[n[0]]}<span class="n">{counts[n[0]].toLocaleString()}</span>{/if}</a>
          {/if}
        {/each}
      </div>
      {#if app.status?.scanning}
        <div class="scan-pill"><span class="spin sm"></span> Checking folders{app.status.lastScan ? ` · ${plural(app.status.lastScan.seen, 'file')}` : '…'}</div>
      {/if}
      {#if app.status?.lockSet && app.unlocked}
        <button class="offline-pill" onclick={lockNow}><Icon name="lock" /><span><b>Lock now</b><br /><small class="muted">Locks Hidden again</small></span></button>
      {/if}
    </nav>
    {#if drawer}<button class="drawer-scrim" aria-label="Close menu" onclick={() => (drawer = false)}></button>{/if}

    <header class="top">
      <button class="ib menu" onclick={() => (drawer = !drawer)} aria-label="Menu"><Icon name="menu" /></button>
      <h1>{r.name === 'search' && r.params.q ? `“${r.params.q}”` : TITLES[r.name] || 'Library'}</h1>
      {#if sub}<span class="sub">{sub}</span>{/if}
      <span class="grow"></span>
      <form class="search" onsubmit={search} role="search">
        <Icon name="search" size={18} />
        <input id="q" bind:value={q} placeholder="Search names, cameras, lenses, folders…" aria-label="Search" />
      </form>
      {#if SELECTABLE.has(r.name)}
        <button class="ib" class:on={app.selecting} onclick={() => (app.selecting ? clearSel() : (app.selecting = true))} title="Select (S)" aria-label="Select" aria-pressed={app.selecting}><Icon name="check" /></button>
      {/if}
    </header>

    <main>
      <div class="pad">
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
            <Lock onDone={() => {}} />
          {:else}
            {#if !app.status?.lockSet}<p class="lead">Hidden items stay out of your library, albums and search. <a href="#/settings/privacy">Set a PIN</a> to lock them.</p>{/if}
            <Gallery filter={{ view: 'hidden' }} mode="hidden" scales={false} empty="Nothing hidden" emptyHint="Select photos and choose Hide to keep them out of the way.">
              {#snippet locked()}<Lock onDone={() => {}} />{/snippet}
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
{#if ready && onboard}<Onboarding onDone={() => { localStorage.setItem('fg-onboarded', '1'); sessionStorage.removeItem('fg-replay'); onboarded = true; }} />{/if}
<Dialog />
<Toasts />
