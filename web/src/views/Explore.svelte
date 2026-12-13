<script>
  // Search, before anything is typed: a big search box, people, cameras and kinds of media.
  import Icon from '../lib/Icon.svelte';
  import { api } from '../lib/api.js';
  import { app, go } from '../lib/store.svelte.js';

  let q = $state('');
  let people = $state([]);
  let cameras = $state([]);
  const st = $derived(app.status?.stats || {});

  $effect(() => {
    void app.rev;
    api.cameras().then((c) => (cameras = c.filter((x) => x[0]).slice(0, 12))).catch(() => (cameras = []));
    if (app.status?.aiOn) api.people().then((p) => (people = p.filter((x) => x.cover).slice(0, 8))).catch(() => (people = []));
  });

  const KINDS = $derived([
    ['Videos', 'videos', 'film', st.videos],
    ['Favorites', 'favorites', 'heart', st.favorites],
    ['Places', 'places', 'pin', null],
    ['Albums', 'albums', 'album', st.albums],
    ['Clean up', 'cleanup', 'similar', null],
    ['Recently deleted', 'trash', 'trash', st.trash],
  ]);
  const find = (s) => go(`search?q=${encodeURIComponent(s)}`);
</script>

<div class="explore">
  <form class="search big" role="search" onsubmit={(e) => (e.preventDefault(), q.trim() && find(q.trim()))}>
    <Icon name="search" />
    <!-- svelte-ignore a11y_autofocus -->
    <input bind:value={q} placeholder="Try a file name, a camera like “Pixel”, a lens or a folder" aria-label="Search" autofocus />
  </form>
  <p class="muted hint">Search runs on your own library. Nothing is sent anywhere.</p>

  {#if people.length}
    <div class="sec-h"><h2>People</h2><span class="grow"></span><button class="btn sm" onclick={() => go('people')}>See all</button></div>
    <div class="faces">
      {#each people as p (p.id)}
        <button class="face" onclick={() => go(`people/${p.id}`)}><img src={api.faceUrl(p.cover, 160)} alt="" /><b>{p.name || 'Unnamed'}</b></button>
      {/each}
    </div>
  {/if}

  {#if cameras.length}
    <div class="sec-h"><h2>Cameras</h2></div>
    <div class="pchips">
      {#each cameras as [c, n]}<button class="chip" onclick={() => find(c)}>{c} <span class="muted">{n.toLocaleString()}</span></button>{/each}
    </div>
  {/if}

  <div class="sec-h"><h2>Browse</h2></div>
  <div class="cards kinds">
    {#each KINDS as [l, k, i, n]}
      <button class="kind" onclick={() => go(k)}><Icon name={i} /><span><b>{l}</b>{#if n != null}<small>{n.toLocaleString()}</small>{/if}</span></button>
    {/each}
  </div>
</div>
