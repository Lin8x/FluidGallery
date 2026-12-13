<script>
  // Settings → Updates. See updates.svelte.js for how updates work.
  import { updates, androidStore, check, install, loadInfo, setAuto } from './updates.svelte.js';
  import { toast } from './store.svelte.js';
  import { bytes } from './fmt.js';

  loadInfo();
  const store = androidStore();
  const info = $derived(updates.info);
  const p = $derived(updates.plan);
  const job = $derived(updates.job);
  const busy = $derived(updates.checking || ['downloading', 'installing', 'restarting'].includes(job?.phase));
  const last = $derived(updates.last ? new Date(updates.last).toLocaleString() : '');

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Select the command and copy it'); }
  }
</script>

<section>
  <h3>Updates</h3>
  <div class="rows">
    <div class="row"><span class="grow">Version {info?.current || ''}<br /><small class="muted">{store ? `Installed from ${store}` : info ? `Installed from ${info.installed}` : ''}</small></span></div>
    {#if store}
      <div class="row"><span class="grow">Updates come from {store}<br /><small class="muted">Open {store} to get the newest version.</small></span></div>
    {:else}
      <label class="row"><span class="grow">Check automatically<br /><small class="muted">Asks GitHub once a day while FluidGallery is open. Nothing else is sent.</small></span>
        <input type="checkbox" class="sw" checked={updates.auto} onchange={(e) => setAuto(e.target.checked)} /></label>
      <div class="row">
        <button class="btn sm" onclick={() => check(true)} disabled={busy}>{updates.checking ? 'Checking…' : 'Check for updates'}</button>
        {#if p?.available && p.method === 'button'}
          <button class="btn sm pri" onclick={install} disabled={busy}>Update to {p.latest}</button>
        {/if}
        <span class="grow"></span>
        {#if last && !updates.status}<small class="muted">Last checked {last}</small>{/if}
      </div>
      {#if job?.phase === 'downloading'}
        <div class="row"><span class="grow muted"><span class="spin sm"></span> Downloading {job.version}{job.total ? ` · ${bytes(job.done)} of ${bytes(job.total)}` : job.done ? ` · ${bytes(job.done)}` : ''}</span></div>
      {:else if job?.phase === 'installing'}
        <div class="row"><span class="grow muted"><span class="spin sm"></span> Checked against the release’s signature. Installing…{info?.kind === 'deb' ? ' Your computer may ask for your password.' : ''}</span></div>
      {/if}
      {#if updates.status}<div class="row"><span class="grow" class:warn={/^Couldn|^Lost/.test(updates.status)}>{updates.status}</span></div>{/if}
      {#if p?.available && p.method === 'command' && p.command}
        <div class="row col">
          <span>Installed from {p.installed}, so it updates there. Run this on the computer it’s on:</span>
          <code class="cmd">{p.command}</code>
          <div><button class="btn sm ghost" onclick={() => copy(p.command)}>Copy command</button></div>
        </div>
      {:else if p?.available && p.method === 'download' && p.download}
        <div class="row"><span class="grow">Download the new version and replace this one. Your library and settings stay.</span><a class="btn sm" href={p.download} target="_blank" rel="noopener">Download {p.latest}</a></div>
      {:else if p?.available && p.method === 'page'}
        <div class="row"><span class="grow">This copy can’t update itself. Get {p.latest} from GitHub.</span><a class="btn sm" href={p.page} target="_blank" rel="noopener">Open the release</a></div>
      {/if}
      {#if p?.available && p.notes}
        <details class="row col"><summary>What’s new in {p.latest}</summary><pre class="notes">{p.notes}</pre></details>
      {/if}
    {/if}
    {#if info}<div class="row"><span class="grow muted">All releases</span><a class="btn sm ghost" href={info.releases} target="_blank" rel="noopener">GitHub releases</a></div>{/if}
  </div>
</section>

<style>
  .cmd { display: block; padding: 10px 12px; border-radius: 10px; background: var(--bg3); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; overflow-wrap: anywhere; user-select: all; }
  .notes { margin: 8px 0 0; white-space: pre-wrap; font: inherit; font-size: 13px; color: var(--ink2); max-height: 260px; overflow: auto; }
  summary { cursor: pointer; }
</style>
