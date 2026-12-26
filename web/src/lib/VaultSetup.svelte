<script>
  // Turning on encryption for hidden items: a PIN or password if there's none, then the recovery
  // key. Also a new recovery key, and bringing back hidden items of an earlier install.
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Lock from './Lock.svelte';
  import { api } from './api.js';
  import { app, loadStatus, refresh, toast } from './store.svelte.js';
  import { plural } from './fmt.js';

  /** mode: setup | newkey | recover. onDone(true) when it's done, onDone(false) for not now. */
  let { mode = 'setup', pin = '', onDone = () => {} } = $props();
  let typed = $state(untrack(() => pin));
  let stage = $state(untrack(() => (mode === 'setup' ? 'why' : typed ? 'go' : 'pin')));
  let code = $state('');
  let written = $state(false);
  let entered = $state('');
  let msg = $state('');
  let busy = $state(false);

  const groups = $derived(code.split('-'));
  const say = (e) => (msg = e.message.charAt(0).toUpperCase() + e.message.slice(1));

  $effect(() => { if (stage === 'go') untrack(start); });
  async function start() {
    if (mode === 'recover') return (stage = 'enter');
    busy = true;
    msg = '';
    try {
      code = (await api.vaultSetup(typed)).recoveryKey;
      stage = 'key';
    } catch (e) {
      typed = '';
      stage = 'pin';
      if (e.status !== 401) say(e);
    }
    busy = false;
  }
  function gotPin(p) {
    typed = p;
    stage = 'go';
  }
  async function copy() {
    try { await navigator.clipboard.writeText(code); toast('Recovery key copied. Paste it somewhere safe.'); } catch { toast('Couldn’t copy. Write it down instead.'); }
  }
  async function confirmKey() {
    busy = true;
    try {
      await api.vaultConfirm();
      await loadStatus();
      refresh();
      toast(mode === 'newkey' ? 'The new recovery key works from now on. The old one doesn’t.' : 'Hidden items are now encrypted');
      onDone(true);
    } catch (e) { say(e); }
    busy = false;
  }
  async function bringBack(e) {
    e.preventDefault();
    busy = true;
    msg = '';
    try {
      const r = await api.vaultRecover(entered, typed);
      await loadStatus();
      refresh();
      toast(`Brought back ${plural(r.found || 0, 'hidden item')}`);
      onDone(true);
    } catch (err) { say(err); }
    busy = false;
  }
</script>

<div class="scrim">
  <div class="modal vault" role="dialog" aria-modal="true" aria-label={mode === 'recover' ? 'Bring back hidden items' : 'Encrypt hidden items'}>
    {#if stage === 'why'}
      <h3>Encrypt hidden items</h3>
      <p>Hidden photos and videos are locked away on this device. Other gallery apps and file managers can’t see them, and neither can someone who copies your storage.</p>
      <ul>
        <li>{app.status?.lockSet ? 'Your PIN or password opens them.' : 'You choose a PIN or password that opens them.'}</li>
        <li>You get a recovery key to save. <b>If you forget your PIN or remove the app, only that key opens them.</b></li>
        <li>Copies in other places, such as Google Photos or a chat, stay where they are.</li>
      </ul>
      <div class="row-end"><button class="btn" onclick={() => onDone(false)}>Not now</button><button class="btn pri" onclick={() => (stage = typed ? 'go' : 'pin')}>Continue</button></div>
    {:else if stage === 'pin'}
      {#if msg}<p class="warn">{msg}</p>{/if}
      <Lock mode={app.status?.lockSet ? 'unlock' : 'set'} onDone={gotPin} onCancel={() => onDone(false)} />
    {:else if stage === 'go'}
      <p class="vwait"><span class="spin"></span></p>
    {:else if stage === 'key'}
      <h3>Save your recovery key</h3>
      <p>Write it down or put it in a password manager, not only on this device. FluidGallery can’t show it again, and nobody can make another without your PIN.</p>
      <div class="vkey" aria-label="Recovery key">{#each groups as g}<code>{g}</code>{/each}</div>
      <button class="btn" onclick={copy}><Icon name="copy" size={16} />Copy</button>
      <label class="vcheck"><input type="checkbox" bind:checked={written} />I’ve saved it somewhere safe</label>
      {#if msg}<p class="warn" role="alert">{msg}</p>{/if}
      <div class="row-end"><button class="btn" onclick={() => onDone(false)}>Cancel</button><button class="btn pri" disabled={!written || busy} onclick={confirmKey}>{mode === 'newkey' ? 'Use this key' : 'Turn on'}</button></div>
    {:else}
      <h3>Bring back hidden items</h3>
      <p>Your folders hold encrypted items that FluidGallery hid before it was reinstalled or erased. Enter the recovery key you saved back then.</p>
      <form onsubmit={bringBack}>
        <!-- svelte-ignore a11y_autofocus -->
        <input class="inp" bind:value={entered} autofocus autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Recovery key" placeholder="XXXX-XXXX-…" />
        {#if msg}<p class="warn" role="alert">{msg}</p>{/if}
        <div class="row-end"><button type="button" class="btn" onclick={() => onDone(false)}>Cancel</button><button class="btn pri" disabled={!entered.trim() || busy}>Bring back</button></div>
      </form>
    {/if}
  </div>
</div>
