<script>
  import Icon from './Icon.svelte';
  import Tile from './Tile.svelte';
  import { api } from './api.js';
  import { app, clearSel, errToast, setScale } from './store.svelte.js';
  import { bucketKey, bucketLabel, fmtMonth, plural } from './fmt.js';
  import * as act from './actions.js';

  /** filter: base API filter; mode: normal | trash | hidden | album */
  let { filter = {}, mode = 'normal', empty = 'Nothing here yet.', emptyHint = '', scales = true, locked } = $props();

  const PAGE = 400;
  let items = $state([]);
  let total = $state(0);
  let loading = $state(true);
  let error = $state('');
  let buckets = $state([]);
  let zoom = $state(null); // { from, to, label, parent }
  let tile = $state(Number(localStorage.getItem('fg-tile')) || 150);
  let sentinel = $state();
  let token = 0;

  const scale = $derived(scales ? app.scale : 'days');
  const cards = $derived(scale === 'years' || scale === 'months');
  const f = $derived({ ...filter, ...(zoom ? { from: zoom.from, to: zoom.to } : {}) });

  $effect(() => {
    // Reload when the filter, scale, zoom or anything in the library changes.
    void [JSON.stringify(f), scale, app.rev];
    load();
  });

  async function load() {
    const my = ++token;
    loading = true;
    error = '';
    try {
      if (cards) {
        const b = await api.timeline({ ...f, scale: scale === 'years' ? 'year' : 'month' });
        if (my !== token) return;
        buckets = b;
        items = [];
        total = b.reduce((a, x) => a + x.count, 0);
      } else {
        const r = await api.items({ ...f, limit: PAGE, offset: 0 });
        if (my !== token) return;
        items = r.items;
        total = r.total;
      }
    } catch (e) {
      if (my === token) error = e.status === 403 ? 'locked' : e.message;
    }
    if (my === token) loading = false;
  }

  async function more() {
    if (loading || cards || items.length >= total) return;
    loading = true;
    const my = token;
    try {
      const r = await api.items({ ...f, limit: PAGE, offset: items.length });
      if (my === token) items = [...items, ...r.items];
    } catch (e) { errToast(e); }
    loading = false;
  }

  $effect(() => {
    if (!sentinel) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && more(), { rootMargin: '1200px' });
    io.observe(sentinel);
    return () => io.disconnect();
  });

  const groups = $derived.by(() => {
    if (scale === 'all' || mode === 'trash') return [{ key: '', items }];
    const out = [];
    let cur = null;
    for (const it of items) {
      const k = bucketKey(it.taken, 'days');
      if (!cur || cur.key !== k) out.push((cur = { key: k, t: it.taken, items: [] }));
      cur.items.push(it);
    }
    return out;
  });

  function zoomInto(b) {
    const [y, m] = b.key.split('-').map(Number);
    const from = Date.UTC(y, m ? m - 1 : 0, 1) / 1000;
    const to = (m ? Date.UTC(y, m, 1) : Date.UTC(y + 1, 0, 1)) / 1000;
    zoom = { from, to, label: m ? fmtMonth(b.from) : String(y), parent: m ? zoom : null };
    setScale(m ? 'days' : 'months');
  }
  function zoomOut() {
    if (!zoom) return setScale(scale === 'days' || scale === 'all' ? 'months' : 'years');
    const p = zoom.parent;
    zoom = p;
    setScale(p ? 'months' : scale === 'months' ? 'years' : 'months');
  }

  // ---------- selection ----------
  function toggle(it, e) {
    const s = new Set(app.sel);
    if (e?.shiftKey && app.lastSel != null) {
      const a = items.findIndex((x) => x.id === app.lastSel);
      const b = items.findIndex((x) => x.id === it.id);
      if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.add(items[i].id);
    } else if (s.has(it.id)) s.delete(it.id);
    else s.add(it.id);
    app.sel = s;
    app.lastSel = it.id;
    app.selecting = s.size > 0 || app.selecting;
  }
  function selectGroup(g) {
    const s = new Set(app.sel);
    const all = g.items.every((x) => s.has(x.id));
    g.items.forEach((x) => (all ? s.delete(x.id) : s.add(x.id)));
    app.sel = s;
    app.selecting = true;
  }
  const selItems = $derived(items.filter((x) => app.sel.has(x.id)));
  const ids = $derived([...app.sel]);
  const allFav = $derived(selItems.length > 0 && selItems.every((x) => x.fav));

  function open(it) {
    app.viewer = { items, index: items.indexOf(it), mode, album: filter.album };
  }

  function key(e) {
    if (app.viewer || app.dialog || e.target.closest('input,textarea,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'a' && items.length) {
      e.preventDefault();
      app.sel = new Set(items.map((x) => x.id));
      app.selecting = true;
    } else if (e.key === 'Escape' && app.selecting) clearSel();
    else if ((e.key === 'Delete' || e.key === 'Backspace') && app.sel.size && mode !== 'trash') act.trash(ids).then(clearSel);
    else if ((e.key === '+' || e.key === '=') && !e.ctrlKey) setTile(tile + 30);
    else if (e.key === '-' && !e.ctrlKey) setTile(tile - 30);
  }
  function setTile(v) {
    tile = Math.max(80, Math.min(320, v));
    localStorage.setItem('fg-tile', tile);
  }
  function wheel(e) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setTile(tile - Math.sign(e.deltaY) * 20);
  }
  const run = (p) => Promise.resolve(p).then(clearSel);
</script>

<svelte:window onkeydown={key} />

<div class="gal" style="--tile:{tile}px" onwheel={wheel}>
  {#if scales && mode === 'normal'}
    <div class="gal-bar">
      <div class="seg" role="tablist" aria-label="Time scale">
        {#each [['years', 'Years'], ['months', 'Months'], ['days', 'Days'], ['all', 'All']] as [k, l]}
          <button role="tab" aria-selected={scale === k} class:on={scale === k} onclick={() => setScale(k)}>{l}</button>
        {/each}
      </div>
      {#if zoom}
        <button class="chip on" onclick={zoomOut}><Icon name="left" size={14} /> {zoom.label}</button>
      {/if}
      <span class="muted grow">{total ? plural(total, 'item') : ''}</span>
      <button class="btn sm ghost" onclick={() => (app.selecting = !app.selecting, app.selecting || clearSel())}>{app.selecting ? 'Done' : 'Select'}</button>
    </div>
  {:else if total}
    <div class="gal-bar">
      <span class="muted grow">{plural(total, 'item')}</span>
      <button class="btn sm ghost" onclick={() => (app.selecting = !app.selecting, app.selecting || clearSel())}>{app.selecting ? 'Done' : 'Select'}</button>
    </div>
  {/if}

  {#if error === 'locked'}
    {@render locked?.()}
  {:else if error}
    <div class="empty"><Icon name="info" size={32} /><h3>Couldn’t load this</h3><p>{error}</p><button class="btn" onclick={load}>Try again</button></div>
  {:else if !loading && total === 0}
    <div class="empty"><Icon name="photos" size={36} /><h3>{empty}</h3>{#if emptyHint}<p>{emptyHint}</p>{/if}</div>
  {:else if cards}
    <div class="cards">
      {#each buckets as b (b.key)}
        <button class="card" onclick={() => zoomInto(b)}>
          <img src={api.thumbUrl(b.cover, 320)} alt="" loading="lazy" />
          <span><b>{b.key.length === 4 ? b.key : fmtMonth(b.from)}</b><small>{plural(b.count, 'item')}</small></span>
        </button>
      {/each}
    </div>
  {:else}
    {#each groups as g (g.key)}
      <section>
        {#if g.key}
          <header class="day">
            <h3>{bucketLabel(g.key, g.t)}</h3>
            <button class="btn sm ghost" onclick={() => selectGroup(g)}>
              {g.items.every((x) => app.sel.has(x.id)) ? 'Deselect' : 'Select'}
            </button>
          </header>
        {/if}
        <div class="grid">
          {#each g.items as it (it.id)}
            <Tile item={it} selected={app.sel.has(it.id)} selecting={app.selecting} onopen={open} onselect={toggle} size={tile > 200 ? 1440 : 320} />
          {/each}
        </div>
      </section>
    {/each}
    <div bind:this={sentinel} class="sentinel">{#if loading}<span class="spin"></span>{/if}</div>
  {/if}
</div>

{#if app.sel.size}
  <div class="selbar" role="toolbar" aria-label="Selection">
    <b>{app.sel.size} selected</b>
    <button class="btn sm ghost" onclick={() => (app.sel = new Set(items.map((x) => x.id)))}>All</button>
    <span class="grow"></span>
    {#if mode === 'trash'}
      <button class="btn sm" onclick={() => run(act.restore(ids))}><Icon name="undo" size={16} />Restore</button>
      <button class="btn sm dan" onclick={() => act.purge(ids).then((ok) => ok && clearSel())}><Icon name="trash" size={16} />Delete for good</button>
    {:else}
      <button class="ib" title={allFav ? 'Remove from Favorites' : 'Favorite'} onclick={() => run(act.favorite(ids, !allFav))}><Icon name="heart" /></button>
      <button class="ib" title="Add to album" onclick={() => run(act.addToAlbum(ids))}><Icon name="album" /></button>
      <button class="ib" title="Share" onclick={() => act.share(selItems)}><Icon name="share" /></button>
      <button class="ib" title="Download" onclick={() => act.download(selItems)}><Icon name="download" /></button>
      {#if mode === 'album'}
        <button class="ib" title="Remove from album" onclick={() => run(act.removeFromAlbum(filter.album, ids))}><Icon name="x" /></button>
      {/if}
      {#if mode === 'hidden'}
        <button class="btn sm" onclick={() => run(act.hide(ids, false))}><Icon name="eye" size={16} />Unhide</button>
      {:else}
        <button class="ib" title="Hide" onclick={() => run(act.hide(ids, true))}><Icon name="eyeoff" /></button>
      {/if}
      <button class="ib dan" title="Delete" onclick={() => run(act.trash(ids))}><Icon name="trash" /></button>
    {/if}
    <button class="ib" title="Clear selection" onclick={clearSel}><Icon name="x" /></button>
  </div>
{/if}
