<script>
  // The photo grid, laid out as in the approved mockup: sticky time headers with a select-all circle,
  // a floating zoom pill (Decades … Days, also Ctrl+scroll, pinch and + / -), a year scrubber on the
  // right, and a dark selection bar.
  import Icon from './Icon.svelte';
  import Tile from './Tile.svelte';
  import Memories from './Memories.svelte';
  import { untrack } from 'svelte';
  import { api } from './api.js';
  import { details } from './details.js';
  import { layout } from './layout.svelte.js';
  import { app, clearSel, errToast, setScale, toast } from './store.svelte.js';
  import { SCALES, COARSE, bytes, groupKey, plural } from './fmt.js';
  import * as act from './actions.js';
  import { dragSelect } from './dragselect.js';

  /** filter: base API filter; mode: normal | trash | hidden | album */
  let { filter = {}, mode = 'normal', empty = 'Nothing here yet.', emptyHint = '', scales = true, memories = false, locked } = $props();

  // The whole view is laid out from a short index (every photo's id, time and kind), and only
  // the rows on screen, plus a little above and below, are in the page. So any photo is one
  // scroll away, however old, and the page stays small in a library of any size. The rest of
  // what's known about a photo is fetched when it's needed (details.js).
  let items = $state.raw([]);
  let loading = $state(true);
  let error = $state('');
  let menu = $state(false);
  let root = $state();
  let box = $state();
  let width = $state(0);
  let token = 0;

  const total = $derived(items.length);
  const scale = $derived(scales ? app.scale : 'day');
  const si = $derived(SCALES.findIndex((x) => x[0] === scale));
  const tile = $derived(scales ? SCALES[si]?.[2] || 150 : 150);
  const coarse = $derived(COARSE.has(scale));

  $effect(() => {
    // Reload when the filter or anything in the library changes.
    void [JSON.stringify(filter), app.rev];
    load();
  });

  let loadedKey = null;
  async function load() {
    const my = ++token;
    const key = JSON.stringify(filter);
    if (key !== loadedKey) anchor = null;
    loading = true;
    error = '';
    try {
      const r = await api.index(filter);
      if (my !== token) return;
      loadedKey = key;
      items = r;
    } catch (e) {
      if (my === token) error = e.status === 403 ? 'locked' : e.message;
    }
    if (my === token) loading = false;
  }

  // ---------- layout ----------
  const HEAD = 48; // a group's heading with the space under it (.gh in app.css)
  const SPACE = 22; // between groups
  const cells = $derived.by(() => {
    const compact = layout.wc === 'compact';
    const gap = coarse || compact ? 2 : 3;
    const min = compact && !coarse ? Math.min(tile, layout.w * 0.22) : tile;
    const cols = Math.max(1, Math.floor((width + gap) / (min + gap)));
    return { cols, gap, row: (width - gap * (cols - 1)) / cols + gap };
  });
  // Runs of photos under one heading: [start, end) in `items`.
  const runs = $derived.by(() => {
    if (!items.length) return [];
    if (mode === 'trash') return [{ key: 'all', label: '', start: 0, end: items.length }];
    const out = [];
    let cur = null;
    let day = null;
    for (let i = 0; i < items.length; i++) {
      // Every heading covers whole days, so photos of the same day are in the same run.
      const d = Math.floor(items[i].taken / 86400);
      if (d === day) continue;
      day = d;
      const [key, label] = groupKey(scale, items[i].taken);
      if (cur?.key === key) continue;
      if (cur) cur.end = i;
      out.push((cur = { key, label, start: i, end: items.length }));
    }
    return out;
  });
  const groups = $derived.by(() => {
    let top = 0;
    return runs.map((g) => {
      const head = g.label ? HEAD : 0;
      const height = head + Math.ceil((g.end - g.start) / cells.cols) * cells.row - cells.gap;
      const r = { ...g, top, head, height };
      top += height + SPACE;
      return r;
    });
  });
  const height = $derived(groups.length ? groups.at(-1).top + groups.at(-1).height : 0);

  /** The last group that starts at or above `y`. */
  function groupAt(y) {
    let a = 0, b = groups.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (groups[m].top <= y) a = m; else b = m - 1;
    }
    return a;
  }
  const rowTop = (g, i) => g.top + g.head + Math.floor((i - g.start) / cells.cols) * cells.row;

  // ---------- what's on screen ----------
  const STEP = 240; // rows are added and removed in steps of this many pixels, not every frame
  let from = $state(0);
  let to = $state(1600);
  const shown = $derived.by(() => {
    const out = [];
    if (!width) return out;
    for (let k = groupAt(from); k < groups.length && groups[k].top < to; k++) {
      const g = groups[k];
      if (g.top + g.height < from) continue;
      const rows = Math.ceil((g.end - g.start) / cells.cols);
      const r0 = Math.max(0, Math.min(rows, Math.floor((from - g.top - g.head) / cells.row)));
      const r1 = Math.max(r0, Math.min(rows, Math.ceil((to - g.top - g.head) / cells.row)));
      out.push({ g, y: g.head + r0 * cells.row, items: items.slice(g.start + r0 * cells.cols, Math.min(g.end, g.start + r1 * cells.cols)) });
    }
    return out;
  });

  let main = null;
  /** How far the top of the screen is into the grid (negative above it), in page pixels. */
  function offset() {
    const m = main.getBoundingClientRect();
    // Larger text zooms the page: rectangles are in screen pixels, scrolling isn't.
    const z = m.height / main.offsetHeight || 1;
    return (m.top - box.getBoundingClientRect().top) / z;
  }
  let year = $state(null); // of the photos at the top of the screen
  // The photo at the top of the screen and how far it's scrolled: kept in place when the grid
  // changes around it (new photos, another zoom, the window's shape).
  let anchor = null;
  let placed = -1;
  let frame = 0;
  function look() {
    frame = 0;
    if (!main || !box) return;
    const y = offset();
    const h = main.clientHeight;
    const over = coarse ? h * 0.4 : h * 0.8;
    const f = Math.floor((y - over) / STEP) * STEP;
    const t = Math.ceil((y + h + over) / STEP) * STEP;
    if (f !== from) from = f;
    if (t !== to) to = t;
    if (!groups.length) return;
    const g = groups[groupAt(Math.max(0, y))];
    const i = Math.min(g.end - 1, g.start + Math.max(0, Math.floor((y - g.top - g.head) / cells.row)) * cells.cols);
    // Of the first row that shows below a heading, so a year just jumped to counts.
    const h1 = groups[groupAt(Math.max(0, y + HEAD))];
    const j = Math.min(h1.end - 1, h1.start + Math.max(0, Math.floor((y + HEAD - h1.top - h1.head) / cells.row)) * cells.cols);
    year = new Date(items[j].taken * 1000).getUTCFullYear();
    // Scrolled there by `place`: the anchor is still the one to keep.
    if (Math.abs(main.scrollTop - placed) < 2) return;
    placed = -1;
    anchor = y <= 0 ? null : { id: items[i].id, taken: items[i].taken, by: y - rowTop(g, i) };
  }
  const later = () => { frame ||= requestAnimationFrame(look); };
  function place(i, by = 0) {
    const g = groups[groupOf(i)];
    main.scrollTop += rowTop(g, i) + by - offset();
    placed = main.scrollTop;
    look();
  }
  function groupOf(i) {
    let a = 0, b = groups.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (groups[m].start <= i) a = m; else b = m - 1;
    }
    return a;
  }

  $effect(() => {
    main = root?.closest('main');
    if (!main) return;
    main.addEventListener('scroll', later, { passive: true });
    const ro = new ResizeObserver(later);
    ro.observe(main);
    return () => {
      main.removeEventListener('scroll', later);
      ro.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
    };
  });
  let laid = null;
  $effect(() => {
    const now = groups;
    if (!box || !main || now === laid) return;
    laid = now;
    untrack(() => {
      if (anchor && now.length) {
        let i = items.findIndex((x) => x.id === anchor.id);
        if (i < 0) i = items.findIndex((x) => x.taken <= anchor.taken);
        place(i < 0 ? items.length - 1 : i, Math.min(anchor.by, cells.row));
      } else look();
    });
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
  function tstart(e) { if (scales && !drag && e.touches.length === 2) pinch = dist(e); }
  function tmove(e) {
    if (!pinch || e.touches.length !== 2) return;
    const dd = dist(e);
    if (Math.abs(dd - pinch) > 60) { setSc(si + (dd > pinch ? 1 : -1)); pinch = dd; }
  }

  const years = $derived.by(() => {
    if (!scales) return [];
    const out = [];
    let next = Infinity; // the start of the last year found: the next one is older
    for (const it of items) {
      if (it.taken >= next) continue;
      const y = new Date(it.taken * 1000).getUTCFullYear();
      out.push(y);
      next = Date.UTC(y, 0, 1) / 1000;
    }
    return out;
  });
  function toYear(y) {
    const i = items.findIndex((x) => x.taken < Date.UTC(y + 1, 0, 1) / 1000);
    if (i < 0) return;
    const g = groups[groupOf(i)];
    // To the heading when the year starts a group, else to the row it starts in.
    place(i, i - g.start < cells.cols ? -g.head : -HEAD);
    placed = -1;
    later();
  }

  // ---------- selection ----------
  let ranging = $state(false); // the next photo picked takes everything up to it
  $effect(() => { if (!app.sel.size) ranging = false; });
  function setSel(s, last) {
    app.sel = s;
    if (last != null) app.lastSel = last;
    app.selecting = s.size > 0;
  }
  /** Where a range starts: the photo selected last. */
  const rangeFrom = () => (app.sel.has(app.lastSel) ? app.lastSel : [...app.sel].at(-1));
  /** Selects every photo from one to another, in either direction. */
  function selectRange(from, to) {
    const s = new Set(app.sel);
    const a = items.findIndex((x) => x.id === from);
    const b = items.findIndex((x) => x.id === to);
    if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.add(items[i].id);
    else s.add(to);
    setSel(s, to);
  }
  function toggle(it, e) {
    if ((e?.shiftKey || ranging) && app.sel.size) {
      ranging = false;
      return selectRange(rangeFrom(), it.id);
    }
    const s = new Set(app.sel);
    if (s.has(it.id)) s.delete(it.id);
    else s.add(it.id);
    setSel(s, it.id);
  }

  // Dragging over photos (dragselect.js). Everything between the first photo and the finger
  // gets what the first one got, selected or deselected, and dragging back undoes it.
  let drag = null; // { base: selected before, on, id, from, list, prev, last, moved }
  function dragStart(i) {
    const id = items[i].id;
    ranging = false;
    drag = { base: app.sel, on: !app.sel.has(id), id, from: i, list: items, prev: rangeFrom(), last: -1, moved: false };
    dragTo(i);
  }
  function dragTo(i) {
    if (!drag || i < 0) return;
    if (drag.list !== items) {
      // Photos were added or removed meanwhile.
      const at = items.findIndex((x) => x.id === drag.id);
      if (at < 0) return;
      Object.assign(drag, { list: items, from: at, last: -1 });
    }
    if (i === drag.last) return;
    drag.last = i;
    if (i !== drag.from) drag.moved = true;
    const s = new Set(drag.base);
    for (let k = Math.min(i, drag.from); k <= Math.max(i, drag.from); k++) {
      if (drag.on) s.add(items[k].id); else s.delete(items[k].id);
    }
    setSel(s, items[i].id);
  }
  function dragEnd(held) {
    const d = drag;
    drag = null;
    // Holding a second photo and letting go takes everything between the two.
    if (d && held && d.on && !d.moved && d.prev != null) selectRange(d.prev, d.id);
  }
  /** The photo at a point on screen, or the nearest one. */
  function photoAt(x, y) {
    if (!groups.length || !main || !box) return -1;
    const m = main.getBoundingClientRect();
    const z = m.height / main.offsetHeight || 1;
    const px = (x - box.getBoundingClientRect().left) / z;
    const py = offset() + (y - m.top) / z;
    const g = groups[groupAt(Math.max(0, py))];
    const into = py - g.top - g.head;
    // On a heading: not into its photos yet when coming from above.
    if (into < 0) return drag && drag.from < g.start ? g.start - 1 : g.start;
    const col = Math.max(0, Math.min(cells.cols - 1, Math.floor((px * cells.cols) / width)));
    return Math.min(g.end - 1, g.start + Math.floor(into / cells.row) * cells.cols + col);
  }
  let dragging = null;
  $effect(() => {
    if (!box) return;
    dragging = dragSelect(box, { main: () => main, selecting: () => app.selecting, at: photoAt, start: dragStart, move: dragTo, end: dragEnd });
    return () => dragging.destroy();
  });
  function selectGroup(g) {
    const s = new Set(app.sel);
    const list = items.slice(g.start, g.end);
    const all = list.every((x) => s.has(x.id));
    list.forEach((x) => (all ? s.delete(x.id) : s.add(x.id)));
    app.sel = s;
    app.selecting = s.size > 0;
  }
  const selItems = $derived(app.sel.size ? items.filter((x) => app.sel.has(x.id)) : []);
  const groupOn = (g) => {
    if (app.sel.size < g.end - g.start) return false;
    for (let i = g.start; i < g.end; i++) if (!app.sel.has(items[i].id)) return false;
    return true;
  };
  // Sharing and downloading need the file names and types.
  const withDetails = async (fn) => {
    try { fn(await details(selItems, filter)); } catch (e) { errToast(e); }
  };
  function guestView() {
    const list = selItems.filter((x) => !x.missing);
    if (!list.length) return;
    clearSel();
    app.viewer = { items: list, index: 0, mode: 'guest', filter };
    toast(app.status?.lockSet ? 'Guest view: swiping can’t leave these. Your PIN unlocks it.' : 'Guest view. Set a PIN in Settings › Privacy so leaving needs it.');
  }
  const selBytes = $derived(selItems.reduce((a, x) => a + (x.size || 0), 0));
  const ids = $derived([...app.sel]);
  const allFav = $derived(selItems.length > 0 && selItems.every((x) => x.fav));

  function open(it) {
    app.viewer = { items: items.slice(), index: items.indexOf(it), mode, album: filter.album, filter };
  }

  function key(e) {
    if (app.viewer || app.dialog || app.editor || e.target.closest('input,textarea,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'a' && items.length) {
      e.preventDefault();
      app.sel = new Set(items.map((x) => x.id));
      app.selecting = true;
    } else if (e.key === 'Escape' && (app.selecting || menu)) { dragging?.stop(); clearSel(); menu = false; }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && app.sel.size && mode !== 'trash') act.trash(ids).then(clearSel);
    else if (scales && (e.key === '+' || e.key === '=') && !e.ctrlKey) setSc(si + 1);
    else if (scales && e.key === '-' && !e.ctrlKey) setSc(si - 1);
  }
  const run = (p) => Promise.resolve(p).then(clearSel);
</script>

<svelte:window onkeydown={key} />

<div class="gal" class:coarse class:lib={scales} class:selmode={app.selecting} style="--ts:{tile}px" onwheel={wheel} ontouchstart={tstart} ontouchmove={tmove} ontouchend={() => (pinch = null)} bind:this={root}>
  {#if !scales && total}
    <div class="gal-bar"><span class="muted grow">{plural(total, 'item')}</span></div>
  {/if}

  {#if error === 'locked'}
    {@render locked?.()}
  {:else if error}
    <div class="empty"><Icon name="info" size={32} /><h3>Couldn’t load this</h3><p>{error}</p><button class="btn" onclick={load}>Try again</button></div>
  {:else if !loading && total === 0}
    <div class="empty"><Icon name="photos" size={36} /><h3>{empty}</h3>{#if emptyHint}<p>{emptyHint}</p>{/if}</div>
  {:else}
    {#if memories && !coarse}<Memories />{/if}
    <div class="vgrid" bind:this={box} bind:clientWidth={width} style:height="{height}px" style:--cols={cells.cols} style:--gap="{cells.gap}px">
      {#each shown as { g, y, items: list } (g.key)}
        <section class="grp" style:top="{g.top}px" style:height="{g.height}px">
          {#if g.label}
            {@const all = groupOn(g)}
            {@const n = g.end - g.start}
            <header class="gh">
              <b>{g.label}</b><span>{plural(n, 'item')}</span>
              <button class="ck selall" class:on={all} onclick={() => selectGroup(g)} title="{all ? 'Deselect' : 'Select'} all {n} in {g.label}" aria-label="{all ? 'Deselect' : 'Select'} all in {g.label}" aria-pressed={all}></button>
            </header>
          {/if}
          <div class="grid" style:top="{y}px">
            {#each list as it (it.id)}
              <Tile item={it} {filter} {coarse} selected={app.sel.has(it.id)} selecting={app.selecting} onopen={open} onselect={toggle} />
            {/each}
          </div>
        </section>
      {/each}
    </div>
    {#if loading && !total}<div class="sentinel"><span class="spin"></span></div>{/if}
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
    {#each years as y}<button class:on={year === y} onclick={() => toYear(y)} title={String(y)}>’{String(y).slice(2)}</button>{/each}
  </nav>
{/if}

{#if app.sel.size}
  <div class="selbar" role="toolbar" aria-label="Selection">
    <b role="status">{#if ranging}Now tap the last photo{:else}{app.sel.size.toLocaleString()} selected{selBytes ? ` · ${bytes(selBytes)}` : ''}{/if}</b>
    <span class="acts">
      <button class:on={ranging} aria-pressed={ranging} onclick={() => (ranging = !ranging)} title="Select everything from the last photo you picked to the next one (or Shift-click it)"><Icon name="range" />Select to…</button>
      {#if mode === 'trash'}
        <button onclick={() => run(act.restore(ids))}><Icon name="undo" />Restore</button>
        <button onclick={() => act.purge(ids).then((ok) => ok && clearSel())}><Icon name="trash" />Delete for good</button>
      {:else}
        <button onclick={() => withDetails(act.share)}><Icon name="share" />Share</button>
        <button onclick={() => run(act.addToAlbum(ids))}><Icon name="album" />Album</button>
        <button onclick={() => run(act.favorite(ids, !allFav))}><Icon name="heart" />{allFav ? 'Unfavorite' : 'Favorite'}</button>
        <button onclick={() => withDetails((x) => act.download(x))}><Icon name="download" />Download</button>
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
