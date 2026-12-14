<script>
  import Icon from '../lib/Icon.svelte';
  import Gallery from '../lib/Gallery.svelte';
  import { api } from '../lib/api.js';
  import { app, ask, confirm, errToast, go, loadStatus, prompt, refresh, toast } from '../lib/store.svelte.js';
  import { bytes, plural } from '../lib/fmt.js';

  let { id = null } = $props();
  let people = $state([]);
  let hidden = $state([]);
  let ai = $state(null);
  let loading = $state(true);
  let picking = $state(false);
  let picked = $state(new Set());

  const on = $derived(!!app.status?.aiOn);

  async function load() {
    try {
      ai = await api.ai();
      if (ai.on) [people, hidden] = await Promise.all([api.people(), api.hiddenPeople().catch(() => [])]);
    } catch (e) { errToast(e); }
    loading = false;
  }
  $effect(() => {
    void app.rev;
    void on;
    load();
  });
  // While models download or faces are being found, keep the page fresh.
  $effect(() => {
    if (!ai || !(ai.phase === 'downloading' || ai.searching || (ai.on && ai.pending))) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  });

  const person = $derived(id ? [...people, ...hidden].find((p) => String(p.id) === String(id)) : null);
  const known = $derived(people.filter((p) => p.name));
  const unknown = $derived(people.filter((p) => !p.name));
  const first = (p) => (p.name || '').split(' ')[0] || 'this person';

  async function setHidden(list, h) {
    try {
      for (const p of list) await api.patchPerson(p.id, { hidden: h });
      toast(h ? (list.length > 1 ? `${list.length} hidden from People, search and memories. Photos stay.` : `${label(list[0])} is hidden from People, search and memories`) : 'Shows again');
      picking = false;
      picked = new Set();
      refresh();
    } catch (e) { errToast(e); }
  }
  async function remove(list, notFace = false) {
    const one = list.length === 1;
    if (!notFace && !(await confirm(one ? `Remove ${list[0].name || 'this person'}?` : `Remove ${list.length} people?`, 'Their names and face groups are removed. Photos stay in your library. These faces won’t be grouped again.', 'Remove', true))) return false;
    try {
      for (const p of list) await api.removePerson(p.id);
      toast(notFace ? 'Removed. Thanks, this helps face grouping on this device.' : 'Removed. Photos are still in your library.');
      picking = false;
      picked = new Set();
      refresh();
      return true;
    } catch (e) { errToast(e); }
    return false;
  }
  async function showHidden() {
    const v = await ask({
      title: 'Hidden people',
      body: 'Pick someone to show again in People, search and memories.',
      choices: hidden.map((p) => ({ label: label(p), sub: plural(p.count, 'photo'), value: p.id, thumb: p.cover ? api.faceUrl(p.cover) : null })),
      buttons: [{ label: 'Close', value: null }],
    });
    if (v == null) return;
    await setHidden(hidden.filter((p) => p.id === v), false);
  }
  function notThis() {
    app.selecting = true;
    toast(`Select the photos that aren’t ${first(person)}, then choose “Not this person” in the bar`);
  }
  const label = (p) => p.name || 'Add a name';

  async function turnOn() {
    if (!(await confirm('Turn on People and background removal?', `FluidGallery downloads its face and subject models once (${bytes(ai?.size || 0)}). Everything then runs on this device. No photo or face leaves it.`, 'Turn on'))) return;
    try { ai = await api.setAi(true); await loadStatus(); } catch (e) { errToast(e); }
  }
  async function rename(p) {
    const name = await prompt(p.name ? 'Rename' : 'Who is this?', p.name || '', 'Save', 'Name');
    if (name === null || name === undefined) return;
    try { await api.patchPerson(p.id, { name }); refresh(); } catch (e) { errToast(e); }
  }
  function pick(p) {
    const s = new Set(picked);
    s.has(p.id) ? s.delete(p.id) : s.add(p.id);
    picked = s;
  }
  async function combine(list) {
    const into = await ask({
      title: `These are the same person`,
      body: 'Choose the one to keep. The others join it.',
      choices: list.map((p) => ({ label: label(p), sub: plural(p.count, 'photo'), value: p.id, thumb: p.cover ? api.faceUrl(p.cover) : null })),
      buttons: [{ label: 'Cancel', value: null }],
    });
    if (into == null) return false;
    try {
      await api.mergePeople(into, list.map((p) => p.id));
      toast('Combined');
      picking = false;
      picked = new Set();
      refresh();
      return into;
    } catch (e) { errToast(e); }
    return false;
  }
  async function mergeWith() {
    const others = people.filter((p) => p.id !== person.id);
    const pickOne = await ask({
      title: `Same person as…`,
      choices: others.slice(0, 60).map((p) => ({ label: label(p), sub: plural(p.count, 'photo'), value: p.id, thumb: p.cover ? api.faceUrl(p.cover) : null })),
      buttons: [{ label: 'Cancel', value: null }],
    });
    if (pickOne == null) return;
    const into = await combine([person, others.find((p) => p.id === pickOne)]);
    if (into) go(`people/${into}`);
  }
</script>

{#if !app.status?.ai}
  <div class="empty"><Icon name="people" size={36} /><h3>Not in this build</h3><p>This copy of FluidGallery was built without AI features.</p></div>
{:else if !loading && !ai?.on}
  <div class="empty">
    <Icon name="people" size={36} />
    <h3>Find the people in your photos</h3>
    <p>FluidGallery can group photos by the faces in them, on this device only. It needs a one-time download of {bytes(ai?.size || 0)}.</p>
    <button class="btn pri" onclick={turnOn}>Turn on</button>
  </div>
{:else if id}
  {#if person}
    <div class="page-head">
      <button class="ib" onclick={() => go('people')} aria-label="Back to people"><Icon name="left" /></button>
      {#if person.cover}<img class="face sm" src={api.faceUrl(person.cover, 96)} alt="" />{/if}
      <h2><button class="link plain" onclick={() => rename(person)}>{person.name || 'Who is this?'}</button></h2>
      <span class="grow"></span>
      {#if person.name}
        <button class="btn sm ghost" onclick={() => rename(person)}><Icon name="edit" size={16} />Rename</button>
        {#if people.length > 1}<button class="btn sm ghost" onclick={mergeWith}><Icon name="merge" size={16} />Merge with…</button>{/if}
        <button class="btn sm ghost hide-sm" onclick={notThis}><Icon name="x" size={16} />Not {first(person)}…</button>
        <button class="btn sm ghost" onclick={() => setHidden([person], !person.hidden)}><Icon name={person.hidden ? 'eye' : 'eyeoff'} size={16} />{person.hidden ? 'Show' : 'Hide'}</button>
        <button class="btn sm ghost dan" onclick={async () => { if (await remove([person])) go('people'); }}><Icon name="trash" size={16} />Remove</button>
      {:else}
        <button class="btn sm pri" onclick={() => rename(person)}><Icon name="edit" size={16} />Add a name</button>
        {#if people.length > 1}<button class="btn sm ghost" onclick={mergeWith}><Icon name="merge" size={16} />It’s someone I know…</button>{/if}
        <button class="btn sm ghost" onclick={async () => { await setHidden([person], true); go('people'); }}><Icon name="eyeoff" size={16} />Hide</button>
        <button class="btn sm ghost dan" onclick={async () => { if (await remove([person], true)) go('people'); }}><Icon name="trash" size={16} />Not a face</button>
      {/if}
    </div>
    {#if person.hidden}<p class="pnote"><Icon name="eyeoff" size={16} />Hidden: {label(person)} doesn’t show in People, search or memories.</p>{/if}
    <Gallery filter={{ person: person.id }} scales={false} empty="No photos of this person" />
  {:else if !loading}
    <div class="empty"><h3>That person isn’t here any more</h3><button class="btn" onclick={() => go('people')}>Everyone</button></div>
  {/if}
{:else}
  <div class="gal-bar">
    <span class="muted grow">
      {#if ai?.phase === 'downloading'}<span class="spin sm"></span> Downloading models · {bytes(ai.downloaded)} of {bytes(ai.size)}
      {:else if ai?.phase === 'error'}<span class="warn">Couldn’t get ready: {ai.error}</span> <button class="link" onclick={turnOn}>Try again</button>
      {:else if ai?.pending}<span class="spin sm"></span> Looking for faces · {plural(ai.pending, 'photo')} to go
      {:else}{people.length ? plural(people.length, 'person', 'people') : ''}{/if}
    </span>
    {#if hidden.length}<button class="btn sm ghost" onclick={showHidden}><Icon name="eye" size={16} />Hidden people ({hidden.length})</button>{/if}
    {#if people.length}
      <button class="btn sm ghost" onclick={() => { picking = !picking; picked = new Set(); }}>{#if !picking}<Icon name="check" size={16} />{/if}{picking ? 'Done' : 'Select'}</button>
    {/if}
  </div>
  {#if people.length}<p class="pnote"><Icon name="shield" size={16} />Faces are found and grouped on this device. Nothing is uploaded, and you can turn it off in Settings › Smart features.</p>{/if}
  {#if !loading && !people.length && ai?.phase === 'ready' && !ai.pending}
    <div class="empty"><Icon name="people" size={36} /><h3>No people yet</h3><p>People show up here once someone appears in at least two photos.</p></div>
  {/if}
  {#snippet grid(list)}
    <div class="cards people">
      {#each list as p (p.id)}
        <button class="card" class:picked={picked.has(p.id)} onclick={() => (picking ? pick(p) : go(`people/${p.id}`))} aria-pressed={picking ? picked.has(p.id) : undefined}>
          {#if p.cover}<img class="face" src={api.faceUrl(p.cover)} alt="" loading="lazy" />{:else}<span class="ph face"><Icon name="people" size={30} /></span>{/if}
          <span><b class:muted={!p.name}>{label(p)}</b><small>{plural(p.count, 'photo')}</small></span>
          {#if picking}<i class="pk"><Icon name="check" size={14} /></i>{/if}
        </button>
      {/each}
    </div>
  {/snippet}
  {#if people.length}
    <div class="sec-h"><h2>Known</h2><span class="muted">{plural(known.length, 'person', 'people')}</span></div>
    {#if known.length}{@render grid(known)}{:else}<p class="muted">No named people yet. Open a face below to add a name.</p>{/if}
    <div class="sec-h"><h2>Unknown</h2><span class="muted">{plural(unknown.length, 'face')} without a name · add a name, or merge them into someone you know</span></div>
    {#if unknown.length}{@render grid(unknown)}{:else}<p class="muted">Everyone has a name.</p>{/if}
    <p class="muted small-note">Names, merges and hidden people stay on your devices and go into your backups.</p>
  {/if}
  {#if picking && picked.size}
    {@const sel = people.filter((p) => picked.has(p.id))}
    <div class="selbar">
      <b>{picked.size} selected</b><span class="grow"></span>
      <button class="btn sm" disabled={picked.size < 2} onclick={() => combine(sel)}><Icon name="merge" size={16} />Merge</button>
      <button class="btn sm" onclick={() => setHidden(sel, true)}><Icon name="eyeoff" size={16} />Hide</button>
      <button class="btn sm" onclick={() => remove(sel)}><Icon name="trash" size={16} />Remove</button>
    </div>
  {/if}
{/if}
