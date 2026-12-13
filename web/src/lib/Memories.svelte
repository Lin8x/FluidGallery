<script>
  // "On this day": photos from today's date in earlier years, at the top of the library.
  import { api } from './api.js';
  import { app } from './store.svelte.js';
  import { plural } from './fmt.js';

  let mem = $state([]);

  $effect(() => {
    void app.rev;
    load();
  });

  async function load() {
    try {
      const now = new Date();
      const y0 = now.getFullYear(), m = now.getMonth(), dd = now.getDate();
      const years = (await api.timeline({ scale: 'year' })).map((b) => +b.key).filter((y) => y && y < y0).slice(0, 12);
      const found = await Promise.all(
        years.map(async (y) => {
          const from = Date.UTC(y, m, dd) / 1000;
          const r = await api.items({ from, to: from + 86400, limit: 1 });
          return r.items[0] ? { it: r.items[0], ago: y0 - y, items: r.items } : null;
        }),
      );
      mem = found.filter(Boolean).slice(0, 6);
    } catch {
      mem = [];
    }
  }

  async function open(x) {
    const from = Date.UTC(new Date(x.it.taken * 1000).getUTCFullYear(), new Date().getMonth(), new Date().getDate()) / 1000;
    try {
      const r = await api.items({ from, to: from + 86400, limit: 400 });
      app.viewer = { items: r.items, index: Math.max(0, r.items.findIndex((i) => i.id === x.it.id)), mode: 'normal' };
    } catch {
      app.viewer = { items: [x.it], index: 0, mode: 'normal' };
    }
  }
</script>

{#if mem.length}
  <div class="sec-h"><h2>On this day</h2><span class="muted">From your library</span></div>
  <div class="memrow">
    {#each mem as x (x.it.id)}
      <button class="mem" onclick={() => open(x)} aria-label="{plural(x.ago, 'year')} ago">
        <img src={api.thumbUrl(x.it.id, 640, x.it.hash)} alt="" loading="lazy" />
        <span class="tl">{plural(x.ago, 'year')} ago</span>
      </button>
    {/each}
  </div>
{/if}
