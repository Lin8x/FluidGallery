<script>
  // Command palette (Ctrl+K) and the keyboard shortcuts list (?).
  import Icon from './Icon.svelte';

  let { mode = 'palette', commands = [], onclose } = $props();
  let q = $state('');
  let idx = $state(0);
  let input = $state();

  const KEYS = [
    ['Ctrl K', 'Command palette'], ['?', 'Keyboard shortcuts'], ['/', 'Search'], ['Ctrl L', 'Lock now'],
    ['S', 'Select mode'], ['Ctrl + scroll', 'Zoom the time scale'], ['Shift + click', 'Select a range'],
    ['← →', 'Previous / next photo'], ['I', 'Details and metadata'], ['E', 'Edit'], ['S', 'Save the zoomed view, or the video frame, as a photo'], ['F', 'Favorite'],
    ['Delete', 'Delete'], ['Space', 'Play / pause'], [', .', 'One frame back / forward'], ['Esc', 'Close'],
  ];

  const list = $derived(commands.filter((c) => c.label.toLowerCase().includes(q.trim().toLowerCase())));
  $effect(() => { void q; idx = 0; });
  $effect(() => { if (mode === 'palette') queueMicrotask(() => input?.focus()); });

  function run(c) {
    onclose();
    c.run();
  }
  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); onclose(); }
    else if (mode !== 'palette') return;
    else if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(list.length - 1, idx + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); }
    else if (e.key === 'Enter' && list[idx]) { e.preventDefault(); run(list[idx]); }
  }
</script>

<div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()} onkeydown={key}>
  {#if mode === 'palette'}
    <div class="modal pal" role="dialog" aria-modal="true" aria-label="Command palette">
      <input bind:this={input} bind:value={q} placeholder="Type a command…" aria-label="Command" autocomplete="off" />
      <div class="pal-list" role="listbox">
        {#each list as c, i (c.label)}
          <button class="it" class:on={i === idx} role="option" aria-selected={i === idx} onclick={() => run(c)} onmousemove={() => (idx = i)}><Icon name={c.icon} size={18} />{c.label}{#if c.key}<kbd>{c.key}</kbd>{/if}</button>
        {/each}
        {#if !list.length}<p class="muted" style="padding:12px 18px">No command matches.</p>{/if}
      </div>
    </div>
  {:else}
    <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="kT">
      <h3 id="kT">Keyboard shortcuts</h3>
      <div class="keys">{#each KEYS as [k, l]}<div>{l}<kbd>{k}</kbd></div>{/each}</div>
      <div class="row-end"><button class="btn pri" onclick={onclose}>Close</button></div>
    </div>
  {/if}
</div>
