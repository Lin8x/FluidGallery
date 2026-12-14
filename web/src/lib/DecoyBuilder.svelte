<script>
  // Settings › Privacy › Decoy photos: what the decoy PIN opens.
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, errToast, go, toast } from './store.svelte.js';
  import { plural } from './fmt.js';

  let cfg = $state(null);
  let ids = $state([]);
  let matching = $state(0);
  let busy = $state(false);
  let picking = $state(false);
  let pool = $state([]);
  let poolQ = $state('');
  let fromD = $state('');
  let toD = $state('');

  const day = (s) => (s ? Math.floor(new Date(s + 'T00:00').getTime() / 1000) : null);
  const ymd = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : '');

  $effect(() => {
    api.appState().then((s) => {
      cfg = { ...s.decoy.cfg };
      fromD = ymd(cfg.from);
      toD = ymd(cfg.to);
      roll();
    }).catch(errToast);
  });

  async function roll() {
    busy = true;
    try {
      const r = await api.decoyPreview({ ...cfg, from: day(fromD), to: day(toD) });
      ids = r.ids;
      matching = r.matching;
    } catch (e) { errToast(e); }
    busy = false;
  }
  function set(k, v) {
    cfg = { ...cfg, [k]: v };
    roll();
  }
  async function save() {
    try {
      const c = { ...cfg, from: day(fromD), to: day(toD) };
      const r = await api.saveDecoy(c, ids);
      toast(`Decoy library saved: ${plural(r.count, 'photo')}`);
    } catch (e) { errToast(e); }
  }
  function drop(id) {
    ids = ids.filter((x) => x !== id);
    if (cfg.picked.includes(id)) cfg = { ...cfg, picked: cfg.picked.filter((x) => x !== id) };
  }
  async function openPicker() {
    picking = true;
    try { pool = (await api.items({ view: 'photos', limit: 600, q: poolQ || undefined })).items; } catch (e) { errToast(e); }
  }
  function togglePick(id) {
    const p = cfg.picked.includes(id) ? cfg.picked.filter((x) => x !== id) : [...cfg.picked, id];
    cfg = { ...cfg, picked: p };
  }
</script>

{#if cfg}
  <p class="lead">The decoy PIN opens a normal-looking library made only of these photos. Hidden, albums, people, backups and devices look empty. Hidden photos are never used.</p>
  <section>
    <div class="seg wrap" role="group" aria-label="Decoy photos">
      {#each [['random', 'Random safe photos'], ['hand', 'Only ones I pick'], ['both', 'Both']] as [k, l]}<button class:on={cfg.mode === k} onclick={() => set('mode', k)}>{l}</button>{/each}
    </div>
  </section>
  {#if cfg.mode !== 'hand'}
    <section>
      <h3>Random photos</h3>
      <div class="rows">
        <label class="row"><span class="two grow"><b>How many</b><small class="muted">{cfg.count}</small></span>
          <input type="range" min="12" max="400" value={cfg.count} onchange={(e) => set('count', Number(e.target.value))} style="max-width:220px" /></label>
        <div class="row"><span class="grow">Taken between</span>
          <input class="inp" type="date" style="width:auto" bind:value={fromD} onchange={roll} aria-label="From" /> <span class="muted">and</span>
          <input class="inp" type="date" style="width:auto" bind:value={toD} onchange={roll} aria-label="To" /></div>
        <label class="row"><span class="two grow"><b>No photos with faces</b><small class="muted">Uses People when it’s on</small></span><input type="checkbox" class="sw" checked={cfg.no_faces} onchange={(e) => set('no_faces', e.target.checked)} /></label>
        <label class="row"><span class="two grow"><b>No screenshots</b></span><input type="checkbox" class="sw" checked={cfg.no_docs} onchange={(e) => set('no_docs', e.target.checked)} /></label>
        <label class="row"><span class="two grow"><b>Pick new ones each time the decoy opens</b><small class="muted">Otherwise the same set stays, which looks more natural</small></span><input type="checkbox" class="sw" checked={cfg.shuffle} onchange={(e) => set('shuffle', e.target.checked)} /></label>
      </div>
    </section>
  {/if}
  <div class="sec-h"><h2>{cfg.mode === 'hand' ? 'Your picks' : 'Preview'}</h2><span class="muted">{plural(ids.length, 'photo')} · {cfg.picked.length} picked by hand{cfg.mode !== 'hand' ? ` · ${matching.toLocaleString()} match` : ''}</span><span class="grow"></span>
    {#if cfg.mode !== 'hand'}<button class="btn sm" onclick={roll} disabled={busy}><Icon name="refresh" size={16} />Shuffle</button>{/if}
    <button class="btn sm" onclick={openPicker}><Icon name="plus" size={16} />Pick photos</button></div>
  <div class="dgrid">
    {#each ids.slice(0, 60) as id (id)}
      <div class="dt"><img src={api.thumbUrl(id)} alt="" loading="lazy" /><button class="dx" onclick={() => drop(id)} aria-label="Don’t use this one"><Icon name="x" size={14} /></button></div>
    {/each}
    {#if !ids.length && !busy}<p class="muted">Nothing matches. Pick photos yourself or widen the dates.</p>{/if}
  </div>
  <div class="row-end" style="margin-top:16px">
    <button class="btn" onclick={() => go('settings/privacy')}>Back</button>
    <button class="btn pri" onclick={save} disabled={!ids.length}>Save decoy library</button>
  </div>
{/if}

{#if picking}
  <div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && (picking = false)}>
    <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="dpT">
      <h3 id="dpT">Pick safe photos</h3>
      <form class="search" onsubmit={(e) => { e.preventDefault(); openPicker(); }}><Icon name="search" size={18} /><input bind:value={poolQ} placeholder="Filter by name, camera or folder" aria-label="Filter" /></form>
      <div class="dgrid pick">
        {#each pool as it (it.id)}
          <button class="dt" class:on={cfg.picked.includes(it.id)} onclick={() => togglePick(it.id)} aria-pressed={cfg.picked.includes(it.id)}><img src={api.thumbUrl(it.id)} alt={it.name} loading="lazy" />{#if cfg.picked.includes(it.id)}<i class="pk"><Icon name="check" size={14} /></i>{/if}</button>
        {/each}
      </div>
      <div class="row-end"><span class="muted grow">{cfg.picked.length} picked</span><button class="btn pri" onclick={() => { picking = false; roll(); }}>Done</button></div>
    </div>
  </div>
{/if}
