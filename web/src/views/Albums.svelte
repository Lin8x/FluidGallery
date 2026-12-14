<script>
  import Icon from '../lib/Icon.svelte';
  import Gallery from '../lib/Gallery.svelte';
  import AlbumSplit from '../lib/AlbumSplit.svelte';
  import AlbumShare from '../lib/AlbumShare.svelte';
  import { api } from '../lib/api.js';
  import { app, ask, confirm, errToast, go, prompt, refresh, toast } from '../lib/store.svelte.js';
  import { plural } from '../lib/fmt.js';

  let { id = null } = $props();
  let albums = $state([]);
  let loading = $state(true);
  let picking = $state(false);
  let picked = $state(new Set());
  let splitting = $state(null);
  let sharing = $state(null);

  $effect(() => {
    void app.rev;
    api.albums().then((a) => { albums = a; loading = false; }).catch((e) => { errToast(e); loading = false; });
  });

  const album = $derived(id ? albums.find((a) => String(a.id) === String(id)) : null);

  async function create() {
    const name = await prompt('New album', '', 'Create', 'Album name');
    if (!name) return;
    try {
      const r = await api.createAlbum(name);
      refresh();
      go(`albums/${r.id}`);
    } catch (e) { errToast(e); }
  }
  async function rename() {
    const name = await prompt('Rename album', album.name);
    if (!name || name === album.name) return;
    try { await api.updateAlbum(album.id, { name }); refresh(); } catch (e) { errToast(e); }
  }
  async function remove() {
    if (!(await confirm(`Delete “${album.name}”?`, 'Only the album goes. Its photos and videos stay in your library.', 'Delete album', true))) return;
    try { await api.deleteAlbum(album.id); toast('Album deleted. Its photos are still in your library.'); go('albums'); refresh(); } catch (e) { errToast(e); }
  }
  function pick(a) {
    const s = new Set(picked);
    s.has(a.id) ? s.delete(a.id) : s.add(a.id);
    picked = s;
  }
  async function combine() {
    const list = albums.filter((a) => picked.has(a.id));
    const into = await ask({
      title: `Combine ${list.length} albums`,
      body: 'Everything goes into the album you choose; the others are removed. No photos are deleted.',
      choices: list.map((a) => ({ label: a.name, sub: plural(a.count, 'item'), value: a.id, thumb: a.cover ? api.thumbUrl(a.cover) : null })),
      buttons: [{ label: 'Cancel', value: null }],
    });
    if (into == null) return;
    try {
      await api.mergeAlbums(into, list.map((a) => a.id));
      toast(`Combined into “${list.find((a) => a.id === into).name}”`);
      picking = false;
      picked = new Set();
      refresh();
    } catch (e) { errToast(e); }
  }
  async function deletePicked() {
    if (!(await confirm(`Delete ${plural(picked.size, 'album')}?`, 'Only the albums go. Their photos stay in your library.', 'Delete', true))) return;
    try {
      for (const a of picked) await api.deleteAlbum(a);
      picking = false;
      picked = new Set();
      refresh();
    } catch (e) { errToast(e); }
  }
</script>

{#if id}
  {#if album}
    <div class="page-head">
      <button class="ib" onclick={() => go('albums')} aria-label="Back to albums"><Icon name="left" /></button>
      <h2>{album.name}</h2>
      <span class="grow"></span>
      <button class="btn sm ghost" onclick={() => (sharing = album)}><Icon name="link" size={16} />Share with people</button>
      <button class="btn sm ghost" disabled={album.count < 2} onclick={() => (splitting = album)}><Icon name="split" size={16} />Separate</button>
      <button class="btn sm ghost" onclick={rename}><Icon name="edit" size={16} />Rename</button>
      <button class="btn sm ghost" onclick={remove}><Icon name="trash" size={16} />Delete album</button>
    </div>
    <Gallery filter={{ album: album.id }} mode="album" scales={false} empty="This album is empty" emptyHint="Select photos in your library and choose Add to album." />
  {:else if !loading}
    <div class="empty"><h3>That album isn’t here any more</h3><button class="btn" onclick={() => go('albums')}>All albums</button></div>
  {/if}
{:else}
  <div class="gal-bar">
    <span class="muted grow">{albums.length ? plural(albums.length, 'album') : ''}</span>
    {#if albums.length}
      <button class="btn sm ghost" onclick={() => { picking = !picking; picked = new Set(); }}>{picking ? 'Done' : 'Select'}</button>
    {/if}
    <button class="btn sm pri" onclick={create}><Icon name="plus" size={16} />New album</button>
  </div>
  {#if !loading && !albums.length}
    <div class="empty"><Icon name="album" size={36} /><h3>No albums yet</h3><p>Group photos however you like. They stay in your library too.</p><button class="btn pri" onclick={create}>New album</button></div>
  {/if}
  <div class="cards">
    {#each albums as a (a.id)}
      <button class="card" class:picked={picked.has(a.id)} onclick={() => (picking ? pick(a) : go(`albums/${a.id}`))} aria-pressed={picking ? picked.has(a.id) : undefined}>
        {#if a.cover}<img src={api.thumbUrl(a.cover)} alt="" loading="lazy" />{:else}<span class="ph"><Icon name="album" size={30} /></span>{/if}
        <span><b>{a.name}</b><small>{plural(a.count, 'item')}</small></span>
        {#if picking}<i class="pk"><Icon name="check" size={14} /></i>{/if}
      </button>
    {/each}
  </div>
  {#if picking && picked.size}
    <div class="selbar">
      <b>{picked.size} selected</b><span class="grow"></span>
      <button class="btn sm" disabled={picked.size < 2} onclick={combine}><Icon name="merge" size={16} />Combine</button>
      <button class="btn sm" disabled={picked.size !== 1} onclick={() => (splitting = albums.find((a) => picked.has(a.id)))}><Icon name="split" size={16} />Separate</button>
      <button class="btn sm" disabled={picked.size !== 1} onclick={() => (sharing = albums.find((a) => picked.has(a.id)))}><Icon name="link" size={16} />Share</button>
      <button class="btn sm dan" onclick={deletePicked}><Icon name="trash" size={16} />Delete</button>
    </div>
  {/if}
{/if}
{#if splitting}<AlbumSplit album={splitting} onclose={() => { splitting = null; picking = false; picked = new Set(); }} />{/if}
{#if sharing}<AlbumShare album={sharing} onclose={() => (sharing = null)} />{/if}
