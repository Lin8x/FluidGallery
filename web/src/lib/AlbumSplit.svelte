<script>
  // Separate an album into several, by month, year, type, camera or folder.
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { errToast, go, refresh, toast } from './store.svelte.js';
  import { plural } from './fmt.js';

  let { album, onclose } = $props();
  let items = $state(null);
  let by = $state('Month');
  let keep = $state(true);
  let busy = $state(false);

  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const d = (i) => new Date(i.taken * 1000);
  const folder = (p) => { const s = p.replace(/\\/g, '/').split('/'); return s.at(-2) || 'Folder'; };
  const BY = {
    Month: (i) => `${MON[d(i).getMonth()]} ${d(i).getFullYear()}`,
    Year: (i) => String(d(i).getFullYear()),
    Type: (i) => (i.kind === 'video' ? 'Videos' : 'Photos'),
    Camera: (i) => [i.make, i.model].filter(Boolean).join(' ') || 'Unknown camera',
    Folder: (i) => folder(i.path),
  };

  $effect(() => {
    (async () => {
      try {
        const all = [];
        for (let off = 0; ; off += 5000) {
          const r = await api.items({ album: album.id, limit: 5000, offset: off });
          all.push(...r.items);
          if (r.items.length < 5000) break;
        }
        items = all;
      } catch (e) { errToast(e); onclose(); }
    })();
  });

  const groups = $derived.by(() => {
    if (!items) return [];
    const m = new Map();
    for (const i of items) {
      const k = BY[by](i);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(i.id);
    }
    return [...m.entries()];
  });

  async function run() {
    busy = true;
    try {
      for (const [g, ids] of groups) await api.createAlbum(`${album.name} · ${g}`, ids);
      if (!keep) await api.deleteAlbum(album.id);
      toast(`Separated into ${plural(groups.length, 'album')}`);
      refresh();
      onclose();
      if (!keep) go('albums');
    } catch (e) { errToast(e); }
    busy = false;
  }
</script>

<div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="spT">
    <h3 id="spT">Separate “{album.name}”</h3>
    <p class="muted">Makes a new album for each group. Photos aren’t copied or moved.</p>
    <div class="seg wrap" role="group" aria-label="Separate by">
      {#each Object.keys(BY) as k}<button class:on={by === k} onclick={() => (by = k)}>{k}</button>{/each}
    </div>
    <div class="rows split-pv">
      {#if !items}<p class="muted"><span class="spin sm"></span> Reading the album…</p>
      {:else}
        {#each groups.slice(0, 8) as [g, ids]}
          <div class="row"><Icon name="album" size={18} /><span class="two"><b>{album.name} · {g}</b><small>{plural(ids.length, 'item')}</small></span></div>
        {/each}
        {#if groups.length > 8}<div class="row muted">and {plural(groups.length - 8, 'more album')}</div>{/if}
      {/if}
    </div>
    <label class="krow"><input type="checkbox" class="sw" bind:checked={keep} /><span class="two"><b>Keep “{album.name}” too</b></span></label>
    <p class="muted small-note">To pick photos yourself, select them in the album and choose Album, then New album.</p>
    <div class="row-end">
      <button class="btn" onclick={onclose}>Cancel</button>
      <button class="btn pri" disabled={!items || busy || groups.length < 2} onclick={run}>{groups.length < 2 ? 'Nothing to separate' : `Make ${plural(groups.length, 'album')}`}</button>
    </div>
  </div>
</div>
