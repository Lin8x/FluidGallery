<script>
  import Icon from '../lib/Icon.svelte';
  import Gallery from '../lib/Gallery.svelte';
  import { api } from '../lib/api.js';
  import { app, errToast, go } from '../lib/store.svelte.js';
  import { coord, fmtShort, fmtYear, plural } from '../lib/fmt.js';

  let { id = null } = $props();
  let places = $state([]);
  let loading = $state(true);
  let cell = $state(0.5);

  $effect(() => {
    void [app.rev, cell];
    loading = true;
    api.places(cell).then((p) => { places = p; loading = false; }).catch((e) => { errToast(e); loading = false; });
  });

  const box = $derived.by(() => {
    if (!id) return null;
    const [lat, lon, c] = id.split(',').map(Number);
    const h = (c || 0.5) / 2 + 0.01;
    return { lat, lon, bbox: [lat - h, lon - h, lat + h, lon + h].map((x) => x.toFixed(5)).join(',') };
  });

  // Fit the map to where the photos are, with some room around.
  const view = $derived.by(() => {
    if (!places.length) return { x: -180, y: -90, w: 360, h: 180 };
    let [a, b, c, d] = [90, 180, -90, -180];
    for (const p of places) { a = Math.min(a, p.lat); c = Math.max(c, p.lat); b = Math.min(b, p.lon); d = Math.max(d, p.lon); }
    const w = Math.max(8, (d - b) * 1.3), h = Math.max(4, (c - a) * 1.3);
    const W = Math.max(w, h * 2), H = W / 2;
    return { x: (b + d) / 2 - W / 2, y: -(a + c) / 2 - H / 2, w: W, h: H };
  });
  const max = $derived(Math.max(1, ...places.map((p) => p.count)));
  const lines = $derived.by(() => {
    const step = view.w > 120 ? 30 : view.w > 30 ? 10 : view.w > 10 ? 2 : 0.5;
    const xs = [], ys = [];
    for (let x = Math.ceil(view.x / step) * step; x <= view.x + view.w; x += step) xs.push(x);
    for (let y = Math.ceil(view.y / step) * step; y <= view.y + view.h; y += step) ys.push(y);
    return { xs, ys };
  });
  const open = (p) => go(`places/${p.lat.toFixed(4)},${p.lon.toFixed(4)},${cell}`);
</script>

{#if box}
  <div class="page-head">
    <button class="ib" onclick={() => go('places')} aria-label="Back to places"><Icon name="left" /></button>
    <h2>{coord(box.lat, box.lon)}</h2>
  </div>
  <Gallery filter={{ bbox: box.bbox }} scales={false} empty="No photos here" />
{:else}
  <div class="gal-bar">
    <span class="muted grow">{places.length ? plural(places.length, 'place') : ''}</span>
    <div class="seg" aria-label="Group places">
      {#each [[5, 'Regions'], [0.5, 'Cities'], [0.05, 'Spots']] as [c, l]}
        <button class:on={cell === c} onclick={() => (cell = c)}>{l}</button>
      {/each}
    </div>
  </div>
  {#if !loading && !places.length}
    <div class="empty"><Icon name="pin" size={36} /><h3>No places yet</h3><p>Photos with a location show up here. Nothing is looked up online.</p></div>
  {:else}
    <svg class="map" viewBox="{view.x} {view.y} {view.w} {view.h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Where your photos were taken">
      {#each lines.xs as x}<line x1={x} x2={x} y1={view.y} y2={view.y + view.h} />{/each}
      {#each lines.ys as y}<line y1={y} y2={y} x1={view.x} x2={view.x + view.w} />{/each}
      {#each places as p}
        <circle cx={p.lon} cy={-p.lat} r={(view.w / 160) * (1 + 2.5 * Math.sqrt(p.count / max))} onclick={() => open(p)} role="button" tabindex="0" aria-label={`${plural(p.count, 'item')} at ${coord(p.lat, p.lon)}`} onkeydown={(e) => e.key === 'Enter' && open(p)}><title>{plural(p.count, 'item')}</title></circle>
      {/each}
    </svg>
    <div class="cards">
      {#each places as p}
        <button class="card" onclick={() => open(p)}>
          <img src={api.thumbUrl(p.cover)} alt="" loading="lazy" />
          <span><b>{coord(p.lat, p.lon)}</b><small>{plural(p.count, 'item')} · {fmtYear(p.from) === fmtYear(p.to) ? fmtShort(p.from) + ' – ' + fmtShort(p.to) : fmtYear(p.from) + ' – ' + fmtYear(p.to)}</small></span>
        </button>
      {/each}
    </div>
  {/if}
{/if}
