<script>
  // The photo grid, laid out as in the approved mockup: sticky time headers with a select-all circle,
  // a floating zoom pill (Decades … Days, also Ctrl+scroll, pinch and + / -), a year scrubber on the
  // right, and a dark selection bar.
  import Icon from './Icon.svelte';
  import Tile from './Tile.svelte';
  import Memories from './Memories.svelte';
  import { api } from './api.js';
  import { app, clearSel, errToast, setScale, toast } from './store.svelte.js';
  import { SCALES, COARSE, bytes, groupKey, plural } from './fmt.js';
  import * as act from './actions.js';

  /** filter: base API filter; mode: normal | trash | hidden | album */
  let { filter = {}, mode = 'normal', empty = 'Nothing here yet.', emptyHint = '', scales = true, memories = false, locked } = $props();

  const PAGE = 400;
  let items = $state([]);
  let total = $state(0);
  let loading = $state(true);
  let error = $state('');
  let years = $state([]);
  let jump = $state(null); // { year, to } when the scrubber jumped past what's loaded
  let menu = $state(false);
  let sentinel = $state();
  let root = $state();
  let token = 0;

  const scale = $derived(scales ? app.scale : 'day');
  const si = $derived(SCALES.findIndex((x) => x[0] === scale));
  const tile = $derived(scales ? SCALES[si]?.[2] || 150 : 150);
  const coarse = $derived(COARSE.has(scale));
  const f = $derived({ ...filter, ...(jump ? { to: jump.to } : {}) });

  $effect(() => {
    // Reload when the filter or anything in the library changes.
    void [JSON.stringify(f), app.rev];
    load();
  });

  $effect(() => {
    void [JSON.stringify(filter), app.rev];
    if (!scales) return;
    api.timeline({ ...filter, scale: 'year' }).then((b) => (years = b.map((x) => +x.key).filter(Boolean))).catch(() => (years = []));
  });

  let loadedKey = '';
  async function load() {
    const my = ++token;
    const key = JSON.stringify(f);
    const keep = key === loadedKey ? items.length : 0;
    loadedKey = key;
    loading = true;
    error = '';
    try {
      // Reloading after a change keeps as many items as were shown, so the grid doesn't jump
      // back while new photos come in.
      const r = await api.items({ ...f, limit: Math.min(Math.max(PAGE, keep), 2000), offset: 0 });
      if (my !== token) return;
      items = r.items;
      total = r.total;
    } catch (e) {
      if (my === token) error = e.status === 403 ? 'locked' : e.message;
    }
    if (my === token) loading = false;
  }

  async function more() {
    if (loading || items.length >= total) return;
    loading = true;
    const my = token;
    try {
      const r = await api.items({ ...f, limit: PAGE, offset: items.length });
      if (my === token) {
        // Items added since the first page shift the pages; skip any already shown.
        const seen = new Set(items.map((x) => x.id));
        items = [...items, ...r.items.filter((x) => !seen.has(x.id))];
      }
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
    if (mode === 'trash') return [{ key: '', items }];
    const out = [];
    const used = new Map();
    let cur = null;
    for (const it of items) {
      const [k, l] = groupKey(scale, it.taken);
      if (!cur || cur.base !== k) {
        // A date can show up again when an item was just added out of order; keep keys unique.
        const n = (used.get(k) || 0) + 1;
        used.set(k, n);
        out.push((cur = { key: n > 1 ? `${k}#${n}` : k, base: k, label: l, y: new Date(it.taken * 1000).getUTCFullYear(), items: [] }));
      }
      cur.items.push(it);
    }
    return out;
  });

  // ---------- zoom by time ----------
  function setSc(i) {
    i = Math.max(0, Math.min(SCALES.length - 1, i));
    if (SCALES[i][0] !== scale) setScale(SCALES[i][0]);
    menu = false;
  }
  function wheel(e) {
    if (!e.ctrlKey || !scales) return;
    e.preventDefault();
    setSc(si + (e.deltaY > 0 ? -1 : 1));
  }
  let pinch = null;
  const dist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  function tstart(e) { if (scales && e.touches.length === 2) pinch = dist(e); }
  function tmove(e) {
    if (!pinch || e.touches.length !== 2) return;
    const dd = dist(e);
    if (Math.abs(dd - pinch) > 60) { setSc(si + (dd > pinch ? 1 : -1)); pinch = dd; }
  }

  function toYear(y) {
    const sec = root?.querySelector(`section[data-y="${y}"]`);
    if (sec && !jump) return sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    jump = y === years[0] ? null : { year: y, to: Date.UTC(y + 1, 0, 1) / 1000 };
    root?.closest('main')?.scrollTo({ top: 0 });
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
    app.selecting = s.size > 0;
  }
  function selectGroup(g) {
    const s = new Set(app.sel);
    const all = g.items.every((x) => s.has(x.id));
    g.items.forEach((x) => (all ? s.delete(x.id) : s.add(x.id)));
    app.sel = s;
    app.selecting = s.size > 0;
  }
  const selItems = $derived(items.filter((x) => app.sel.has(x.id)));
  function guestView() {
    const list = selItems.filter((x) => !x.missing);
    if (!list.length) return;
    clearSel();
    app.viewer = { items: list, index: 0, mode: 'guest' };
    toast(app.status?.lockSet ? 'Guest view: swiping can’t leave these. Your PIN unlocks it.' : 'Guest view. Set a PIN in Settings › Privacy so leaving needs it.');
  }
  const selBytes = $derived(selItems.reduce((a, x) => a + (x.size || 0), 0));
  const ids = $derived([...app.sel]);
  const allFav = $derived(selItems.length > 0 && selItems.every((x) => x.fav));

  function open(it) {
    app.viewer = { items, index: items.indexOf(it), mode, album: filter.album };
  }

  function key(e) {
    if (app.viewer || app.dialog || app.editor || e.target.closest('input,textarea,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'a' && items.length) {
      e.preventDefault();
      app.sel = new Set(items.map((x) => x.id));
      app.selecting = true;
    } else if (e.key === 'Escape' && (app.selecting || menu)) { clearSel(); menu = false; }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && app.sel.size && mode !== 'trash') act.trash(ids).then(clearSel);
    else if (scales && (e.key === '+' || e.key === '=') && !e.ctrlKey) setSc(si + 1);
    else if (scales && e.key === '-' && !e.ctrlKey) setSc(si - 1);
  }
  const run = (p) => Promise.resolve(p).then(clearSel);
</script>

<svelte:window onkeydown={key} />

<div class="gal" class:coarse class:lib={scales} class:selmode={app.selecting} style="--ts:{tile}px" onwheel={wheel} ontouchstart={tstart} ontouchmove={tmove} ontouchend={() => (pinch = null)} bind:this={root}>
  {#if jump}
    <div class="gal-bar"><button class="chip on" onclick={() => (jump = null)}><Icon name="left" size={14} /> Back to newest</button><span class="muted">From {jump.year} and before</span></div>
  {:else if !scales && total}
    <div class="gal-bar"><span class="muted grow">{plural(total, 'item')}</span></div>
  {/if}

  {#if error === 'locked'}
    {@render locked?.()}
  {:else if error}
    <div class="empty"><Icon name="info" size={32} /><h3>Couldn’t load this</h3><p>{error}</p><button class="btn" onclick={load}>Try again</button></div>
  {:else if !loading && total === 0}
    <div class="empty"><Icon name="photos" size={36} /><h3>{empty}</h3>{#if emptyHint}<p>{emptyHint}</p>{/if}</div>
  {:else}
    {#if memories && !jump && !coarse}<Memories />{/if}
    {#each groups as g (g.key)}
      <section class="grp" data-y={g.y}>
        {#if g.key}
          {@const all = g.items.every((x) => app.sel.has(x.id))}
          <header class="gh">
            <b>{g.label}</b><span>{plural(g.items.length, 'item')}</span>
            <button class="ck selall" class:on={all} onclick={() => selectGroup(g)} title="{all ? 'Deselect' : 'Select'} all {g.items.length} in {g.label}" aria-label="{all ? 'Deselect' : 'Select'} all in {g.label}" aria-pressed={all}></button>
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

{#if scales && total && !app.sel.size}
  <div class="zoomcap" role="toolbar" aria-label="Zoom by time">
    <button class="ib" onclick={() => setSc(si - 1)} disabled={si <= 0} aria-label="Show more (zoom out)" title="Show more (−)"><Icon name="zoomout" /></button>
    <button class="zl" onclick={() => (menu = !menu)} aria-haspopup="true" aria-expanded={menu}>{SCALES[si]?.[1]}</button>
    <button class="ib" onclick={() => setSc(si + 1)} disabled={si >= SCALES.length - 1} aria-label="Show less (zoom in)" title="Show less (+)"><Icon name="zoomin" /></button>
    {#if menu}
      <div class="zmenu" role="menu">
        <small>Show photos by</small>
        {#each SCALES as [k, l], i}
          <button role="menuitemradio" aria-checked={k === scale} class:on={k === scale} onclick={() => setSc(i)}>{l}{#if k === scale}<Icon name="check" size={16} />{/if}</button>
        {/each}
        <small>Pinch or Ctrl+scroll to zoom</small>
      </div>
    {/if}
  </div>
{/if}
{#if scales && years.length > 1}
  <nav class="scrub" aria-label="Jump to year">
    {#each years as y}<button class:on={jump?.year === y} onclick={() => toYear(y)} title={String(y)}>’{String(y).slice(2)}</button>{/each}
  </nav>
{/if}

{#if app.sel.size}
  <div class="selbar" role="toolbar" aria-label="Selection">
    <b>{app.sel.size.toLocaleString()} selected{selBytes ? ` · ${bytes(selBytes)}` : ''}</b>
    <span class="acts">
      {#if mode === 'trash'}
        <button onclick={() => run(act.restore(ids))}><Icon name="undo" />Restore</button>
        <button onclick={() => act.purge(ids).then((ok) => ok && clearSel())}><Icon name="trash" />Delete for good</button>
      {:else}
        <button onclick={() => act.share(selItems)}><Icon name="share" />Share</button>
        <button onclick={() => run(act.addToAlbum(ids))}><Icon name="album" />Album</button>
        <button onclick={() => run(act.favorite(ids, !allFav))}><Icon name="heart" />{allFav ? 'Unfavorite' : 'Favorite'}</button>
        <button onclick={() => act.download(selItems)}><Icon name="download" />Download</button>
        {#if mode !== 'hidden'}<button onclick={guestView} title="Hand your device over showing only these"><Icon name="eye" />Show only these</button>{/if}
        {#if mode === 'album'}<button onclick={() => run(act.removeFromAlbum(filter.album, ids))}><Icon name="x" />Remove</button>{/if}
        {#if filter.person}<button onclick={() => run(act.notPerson(filter.person, ids))}><Icon name="x" />Not this person</button>{/if}
        {#if mode === 'hidden'}
          <button onclick={() => run(act.hide(ids, false))}><Icon name="eye" />Unhide</button>
        {:else}
          <button onclick={() => run(act.hide(ids, true))}><Icon name="eyeoff" />Hide</button>
        {/if}
        <button onclick={() => run(act.trash(ids))}><Icon name="trash" />Delete</button>
      {/if}
      <button onclick={() => (app.sel = new Set(items.map((x) => x.id)))}><Icon name="check" />All</button>
    </span>
    <button class="clr" onclick={clearSel} aria-label="Clear selection" title="Clear selection (Esc)"><Icon name="x" /></button>
  </div>
{/if}
