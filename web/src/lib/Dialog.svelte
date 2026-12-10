<script>
  import { app } from './store.svelte.js';
  let text = $state('');
  let input = $state();
  let box = $state();
  $effect(() => {
    if (app.dialog) {
      text = app.dialog.input?.value || '';
      queueMicrotask(() => (input ? input.select() : box?.querySelector('.btn.pri,.btn.dan')?.focus()));
    }
  });
  const done = (v) => app.dialog.resolve(app.dialog.input ? { value: v, text } : v);
  function key(e) {
    if (e.key === 'Escape') done(app.dialog.buttons?.[0]?.value ?? null);
    if (e.key === 'Enter' && app.dialog.input) done(app.dialog.buttons.at(-1).value);
  }
</script>

{#if app.dialog}
  <div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && done(app.dialog.buttons?.[0]?.value ?? null)} onkeydown={key}>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="dlgT" bind:this={box}>
      <h3 id="dlgT">{app.dialog.title}</h3>
      {#if app.dialog.body}<p>{app.dialog.body}</p>{/if}
      {#if app.dialog.input}
        <input class="inp" type={app.dialog.input.type || 'text'} autocomplete="off" bind:this={input} bind:value={text} placeholder={app.dialog.input.placeholder || ''} />
      {/if}
      {#if app.dialog.choices}
        <div class="choices">
          {#each app.dialog.choices as c}
            <button class="choice" onclick={() => done(c.value)}>
              {#if c.thumb}<img src={c.thumb} alt="" loading="lazy" />{:else}<span class="ph"></span>{/if}
              <span><b>{c.label}</b>{#if c.sub}<small>{c.sub}</small>{/if}</span>
            </button>
          {/each}
        </div>
      {/if}
      <div class="row-end">
        {#each app.dialog.buttons || [] as b}
          <button class="btn {b.kind || ''}" onclick={() => done(b.value)}>{b.label}</button>
        {/each}
      </div>
    </div>
  </div>
{/if}
