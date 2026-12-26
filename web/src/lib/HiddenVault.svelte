<script>
  // On top of Hidden: whether its items are encrypted, the progress, and the setup.
  import { untrack } from 'svelte';
  import VaultSetup from './VaultSetup.svelte';
  import { api } from './api.js';
  import { app, refresh } from './store.svelte.js';
  import { plural } from './fmt.js';

  /** pin: what was just typed to open Hidden; forgotten once the setup is done or put off. */
  let { pin = $bindable('') } = $props();
  let v = $state(null);
  let setup = $state(null);
  let timer;

  async function load() {
    clearTimeout(timer);
    const was = v;
    try { v = await api.vault(); } catch { return; }
    if (v.working) timer = setTimeout(load, 1000);
    else if (was?.working) refresh();
    if (v.on || v.readOnly || setup) return;
    // Right after unlocking for the first time since this came, or when hiding asked for it.
    if (app.protect || (pin && !localStorage.getItem('fg-encrypt-later'))) setup = v.elsewhere ? 'recover' : 'setup';
    else pin = '';
  }
  $effect(() => { void app.rev; untrack(load); return () => clearTimeout(timer); });
  function done(ok) {
    setup = null;
    pin = '';
    app.protect = false;
    if (!ok) localStorage.setItem('fg-encrypt-later', '1');
    load();
  }
</script>

{#if setup}<VaultSetup mode={setup} {pin} onDone={done} />{/if}
{#if v && !v.readOnly}
  {#if v.elsewhere}
    <div class="vnote"><span>Your folders hold encrypted items from an earlier install of FluidGallery.</span><button class="btn sm" onclick={() => (setup = 'recover')}>Bring them back</button></div>
  {/if}
  {#if !v.on}
    <div class="vnote"><span>These aren’t encrypted{app.status?.lockSet ? '' : ' or locked'}. Other gallery apps can still show them.</span><button class="btn sm pri" onclick={() => (setup = 'setup')}>Lock them away</button></div>
  {:else if v.working && v.waiting}
    <div class="vnote" role="status"><span><span class="spin sm"></span> Encrypting · {plural(v.waiting, 'item')} to go</span></div>
  {:else if v.error}
    <div class="vnote warn" role="alert"><span>{plural(v.waiting, 'hidden item')} couldn’t be encrypted, so other apps can still see {v.waiting === 1 ? 'it' : 'them'}: {v.error}</span></div>
  {/if}
{/if}
