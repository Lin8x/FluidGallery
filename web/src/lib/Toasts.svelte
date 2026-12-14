<script>
  import { app } from './store.svelte.js';
</script>

<div class="toasts" role="status" aria-live="polite">
  {#each app.toasts as t (t.id)}
    <div class="toast {t.kind}">
      <span>{t.text}</span>
      {#if t.action}<button onclick={() => { t.onAction?.(); app.toasts = app.toasts.filter((x) => x.id !== t.id); }}>{t.action}</button>{/if}
    </div>
  {/each}
</div>
