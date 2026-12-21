<script>
  // Folders: the library as it is on disk. The top lists the library's folders; opening one
  // shows the folders inside it, then the photos and videos right in it. A folder can be hidden
  // from the gallery, and every folder inside it goes with it: it leaves Library, search,
  // albums, places and the counts, but stays here (under "Show hidden folders") so it can be
  // opened or shown again. Nothing on disk changes.
  import Icon from '../lib/Icon.svelte';
  import Gallery from '../lib/Gallery.svelte';
  import { api } from '../lib/api.js';
  import { app, confirm, errToast, go, loadStatus, refresh, toast } from '../lib/store.svelte.js';
  import { plural } from '../lib/fmt.js';

  let { path = '' } = $props();
  let page = $state(null);
  let loading = $state(true);
  let error = $state('');
  let showHidden = $state(localStorage.getItem('fg-show-hidden-folders') === '1');
  let token = 0;

  $effect(() => {
    void [path, app.rev];
    load();
  });
  async function load() {
    const my = ++token;
    loading = true;
    try {
      const p = await api.browseFolders(path || undefined);
      if (my !== token) return;
      page = p;
      error = '';
    } catch (e) {
      if (my !== token) return;
      page = null;
      error = e.status === 404 ? 'missing' : e.message;
    } finally {
      if (my === token) loading = false;
    }
  }

  const folder = $derived(page?.folder || null);
  const hiddenCount = $derived((page?.folders || []).filter((f) => f.hidden && !folder?.hidden).length);
  // Inside a hidden folder everything is hidden, so list it all.
  const list = $derived((page?.folders || []).filter((f) => showHidden || folder?.hidden || !f.hidden));

  const open = (p) => go(`folders?path=${encodeURIComponent(p)}`);
  const up = () => go(page?.parent ? `folders?path=${encodeURIComponent(page.parent)}` : 'folders');
  function toggleShowHidden() {
    showHidden = !showHidden;
    localStorage.setItem('fg-show-hidden-folders', showHidden ? '1' : '0');
  }
  function detail(f) {
    const bits = [plural(f.count, 'item')];
    if (f.folders) bits.push(plural(f.folders, 'folder'));
    return bits.join(' · ');
  }

  async function hide(f) {
    const inside = f.folders ? ' and every folder inside it' : '';
    if (!(await confirm(`Hide “${f.name}” from your library?`, `${f.path}\n\nIts ${plural(f.count, 'photo or video', 'photos and videos')}${inside} stay out of Library, search, albums, places and memories. Nothing on disk changes, and you can still open it from Folders.`, 'Hide folder'))) return;
    try {
      await api.hideFolder(f.path);
      toast(`“${f.name}” is hidden from your library`);
      loadStatus();
      refresh();
    } catch (e) { errToast(e); }
  }
  async function show(p, name) {
    try {
      await api.showFolder(p);
      toast(`“${name}” shows in your library again`);
      loadStatus();
      refresh();
    } catch (e) { errToast(e); }
  }
  const nameOf = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
</script>

{#if folder}
  <div class="page-head">
    <button class="ib" onclick={up} aria-label={page.parent ? 'Up one folder' : 'All folders'}><Icon name="left" /></button>
    <span class="grow fold-title"><h2>{folder.name}</h2><small class="muted path">{folder.path}</small></span>
    {#if folder.hidden && folder.hidden_by === folder.path}
      <button class="btn sm" onclick={() => show(folder.path, folder.name)}><Icon name="eye" size={16} />Show in library</button>
    {:else if !folder.hidden}
      <button class="btn sm ghost" onclick={() => hide(folder)}><Icon name="eyeoff" size={16} />Hide from library</button>
    {/if}
  </div>
  {#if folder.hidden}
    <div class="fold-note" role="status"><Icon name="eyeoff" />
      {#if folder.hidden_by === folder.path}
        <span>This folder{folder.folders ? ' and the folders inside it are' : ' is'} hidden from your library, search, albums and places.</span>
      {:else}
        <span>Hidden from your library because “{nameOf(folder.hidden_by)}” is hidden.</span>
        <button class="btn sm ghost" onclick={() => show(folder.hidden_by, nameOf(folder.hidden_by))}>Show “{nameOf(folder.hidden_by)}”</button>
      {/if}
    </div>
  {/if}
{:else if !path}
  <p class="lead">Your photos and videos as they’re kept on disk. Open a folder to see the folders inside it. Hide a folder to keep it, and everything inside it, out of your library.</p>
{/if}

{#if error === 'missing'}
  <div class="empty"><Icon name="folder" size={36} /><h3>That folder isn’t in your library</h3><button class="btn" onclick={() => go('folders')}>All folders</button></div>
{:else if error}
  <div class="empty"><h3>Couldn’t load folders</h3><p>{error}</p><button class="btn" onclick={load}>Try again</button></div>
{:else if page}
  {#if !path && !page.folders.length}
    <div class="empty"><Icon name="folder" size={36} /><h3>No folders yet</h3><p>Add the folders where your photos and videos are.</p><button class="btn pri" onclick={() => go('settings/library')}>Add a folder</button></div>
  {/if}
  {#if page.folders.length}
    <div class="gal-bar">
      <span class="muted grow">{folder ? plural(page.folders.length, 'folder') : ''}</span>
      {#if hiddenCount}
        <button class="chip" class:on={showHidden} onclick={toggleShowHidden} aria-pressed={showHidden}><Icon name={showHidden ? 'eye' : 'eyeoff'} size={16} />{showHidden ? 'Showing' : 'Show'} {plural(hiddenCount, 'hidden folder')}</button>
      {/if}
    </div>
    <div class="cards folders">
      {#each list as f (f.path)}
        <div class="card fold" class:hid={f.hidden}>
          <button class="fold-open" onclick={() => open(f.path)} aria-label={`Open ${f.name}`}>
            {#if f.cover}<img src={api.thumbUrl(f.cover)} alt="" loading="lazy" />{:else}<span class="ph"><Icon name="folder" size={30} /></span>{/if}
            <span><b>{#if f.hidden}<Icon name="eyeoff" size={14} /> {/if}{f.name}</b><small>{detail(f)}</small></span>
          </button>
          {#if !f.hidden}
            <button class="ib sm fold-act" onclick={() => hide(f)} title="Hide from library" aria-label={`Hide ${f.name} from library`}><Icon name="eyeoff" size={16} /></button>
          {:else if f.hidden_by === f.path}
            <button class="ib sm fold-act" onclick={() => show(f.path, f.name)} title="Show in library" aria-label={`Show ${f.name} in library`}><Icon name="eye" size={16} /></button>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
  {#if folder && folder.here}
    {#if page.folders.length}<h3 class="fold-sub">In “{folder.name}”</h3>{/if}
    <Gallery filter={{ folder: folder.path }} scales={false} empty="Nothing right in this folder" />
  {:else if folder && !page.folders.length}
    <div class="empty"><Icon name="folder" size={36} /><h3>Nothing in this folder</h3><p>Photos and videos you put here show up after the next check.</p></div>
  {/if}
{:else if loading}
  <div class="empty"><span class="spin"></span></div>
{/if}
