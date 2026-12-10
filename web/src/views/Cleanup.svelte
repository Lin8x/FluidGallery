<script>
  import Icon from '../lib/Icon.svelte';
  import Tile from '../lib/Tile.svelte';
  import { api } from '../lib/api.js';
  import { app, confirm, errToast, go } from '../lib/store.svelte.js';
  import { bytes, fmtDay, plural } from '../lib/fmt.js';
  import * as act from '../lib/actions.js';

  let { id = null } = $props();
  let sum = $state(null);
  let list = $state(null);

  $effect(() => {
    void app.rev;
    api.cleanup().then((s) => (sum = s)).catch(errToast);
    if (id) api.cleanupList(id).then((l) => (list = l)).catch(errToast);
  });

  const kinds = [
    ['duplicates', 'Duplicates', 'similar', 'Exact copies of the same file. The oldest copy is kept.', 'duplicates', 'duplicate_bytes'],
    ['screenshots', 'Screenshots', 'frame', 'Screenshots, oldest first.', 'screenshots', 'screenshot_bytes'],
    ['large-videos', 'Large videos', 'film', 'Videos over 200 MB, largest first.', 'large_videos', 'large_video_bytes'],
  ];
  const kind = $derived(kinds.find((k) => k[0] === id));

  async function trashCopies() {
    const extra = list.flatMap((g) => g.items.slice(1).map((x) => x.id));
    if (!extra.length) return;
    if (!(await confirm(`Move ${plural(extra.length, 'copy', 'copies')} to Recently deleted?`, 'One copy of each stays. You can restore them for a while.', 'Move to Recently deleted'))) return;
    await act.trash(extra);
  }
  async function trashAll() {
    const ids = list.map((x) => x.id);
    if (!(await confirm(`Move ${plural(ids.length, 'item')} to Recently deleted?`, 'You can restore them for a while.', 'Move to Recently deleted'))) return;
    await act.trash(ids);
  }
  const openIn = (items, it) => (app.viewer = { items, index: items.indexOf(it), mode: 'normal' });
</script>

{#if !id}
  <p class="lead">Free up space by clearing out what you don’t need. Nothing is deleted for good until Recently deleted is emptied.</p>
  <div class="cards wide">
    {#each kinds as [k, label, icon, desc, n, b]}
      <button class="tool-card" onclick={() => go(`cleanup/${k}`)}>
        <Icon name={icon} size={26} />
        <span><b>{label}</b><small>{desc}</small></span>
        <em>{sum ? (sum[n] ? `${plural(sum[n], 'item')} · ${bytes(sum[b])}` : 'None') : ''}</em>
      </button>
    {/each}
  </div>
{:else if kind}
  <div class="page-head">
    <button class="ib" onclick={() => go('cleanup')} aria-label="Back"><Icon name="left" /></button>
    <h2>{kind[1]}</h2>
    <span class="grow"></span>
    {#if list?.length}
      {#if id === 'duplicates'}<button class="btn sm pri" onclick={trashCopies}>Keep one of each</button>
      {:else}<button class="btn sm pri" onclick={trashAll}>Move all to Recently deleted</button>{/if}
    {/if}
  </div>
  <p class="lead">{kind[3]}</p>
  {#if list && !list.length}
    <div class="empty"><Icon name="check" size={36} /><h3>Nothing to clean up here</h3></div>
  {:else if list && id === 'duplicates'}
    {#each list as g (g.hash)}
      <section class="dup">
        <header class="day"><h3>{plural(g.items.length, 'copy', 'copies')} · {bytes(g.items[0].size)}</h3></header>
        <div class="grid">
          {#each g.items as it, i (it.id)}
            <div class="dupcell">
              <Tile item={it} onopen={(x) => openIn(g.items, x)} />
              <small>{i === 0 ? 'Kept (oldest)' : 'Copy'} · {it.path.split('/').slice(-2, -1)[0] || ''}</small>
            </div>
          {/each}
        </div>
      </section>
    {/each}
  {:else if list}
    <div class="grid">
      {#each list as it (it.id)}
        <div class="dupcell"><Tile item={it} onopen={(x) => openIn(list, x)} /><small>{id === 'large-videos' ? bytes(it.size) : fmtDay(it.taken)}</small></div>
      {/each}
    </div>
  {/if}
{/if}
