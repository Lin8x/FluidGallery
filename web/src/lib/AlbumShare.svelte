<script>
  // Share an album as a link. The page is served by this FluidGallery server.
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { errToast, toast } from './store.svelte.js';
  import { isDesktop } from './desktop.js';
  import * as act from './actions.js';

  let { album, onclose } = $props();
  let share = $state(undefined);
  let perm = $state('view');
  let days = $state(7);
  let usePass = $state(false);
  let pass = $state('');
  let strip = $state(true);
  let busy = $state(false);

  const url = $derived(share ? `${location.origin}/s/${share.token}` : '');
  // The apps listen on this device only, so nobody else could open their links.
  const local = isDesktop || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  $effect(() => {
    api.albumShare(album.id).then((s) => {
      share = s;
      if (s) { perm = s.perm; strip = s.strip; usePass = s.password; days = s.expires ? Math.max(1, Math.round((s.expires * 1000 - Date.now()) / 864e5)) : 0; }
    }).catch((e) => { errToast(e); share = null; });
  });

  async function save() {
    if (usePass && !share?.password && !pass) return toast('Type a password, or turn the password off');
    busy = true;
    try {
      share = await api.setAlbumShare(album.id, { perm, days: Number(days), strip, password: usePass ? (pass || undefined) : '' });
      pass = '';
      toast(share ? 'Link ready' : 'Saved');
    } catch (e) { errToast(e); }
    busy = false;
  }
  async function stop() {
    try { await api.stopAlbumShare(album.id); share = null; toast('Link turned off. It stops working right away.'); } catch (e) { errToast(e); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Couldn’t copy. Select the link and copy it.'); }
  }
  async function sendToApps() {
    try {
      const r = await api.items({ album: album.id, limit: 500 });
      act.share(r.items);
    } catch (e) { errToast(e); }
  }
</script>

<div class="scrim" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="shT">
    <h3 id="shT">Share “{album.name}”</h3>
    {#if local}
      <p class="pnote"><Icon name="server" size={16} />Links come from a FluidGallery server that other people can reach. This app only runs on this device, so share from your server’s web app, or send the photos to other apps instead.</p>
      <div class="row-end">
        <button class="btn" onclick={onclose}>Close</button>
        <button class="btn pri" onclick={sendToApps}><Icon name="share" size={16} />Send to apps</button>
      </div>
    {:else if share === undefined}
      <p class="muted"><span class="spin sm"></span></p>
    {:else}
      <p class="muted">People don’t need FluidGallery or an account to open the link.</p>
      <div class="rows">
        <div class="row"><span class="two"><b>Anyone with the link can</b></span>
          <div class="seg sm"><button class:on={perm === 'view'} onclick={() => (perm = 'view')}>View</button><button class:on={perm === 'download'} onclick={() => (perm = 'download')}>View and download</button></div></div>
        <div class="row"><span class="two"><b>Link expires</b></span>
          <select class="inp" style="width:auto" bind:value={days}><option value={1}>In 24 hours</option><option value={7}>In 7 days</option><option value={30}>In 30 days</option><option value={0}>Never</option>{#if ![0, 1, 7, 30].includes(Number(days))}<option value={days}>In {days} days</option>{/if}</select></div>
        <label class="row"><input type="checkbox" class="sw" bind:checked={usePass} /><span class="two"><b>Require a password</b></span></label>
        {#if usePass}<div class="row"><input class="inp" type="password" autocomplete="new-password" placeholder={share?.password ? 'Keep the current password' : 'Password'} bind:value={pass} /></div>{/if}
        <label class="row"><input type="checkbox" class="sw" bind:checked={strip} /><span class="two"><b>Remove location, camera and dates from downloads</b><small>Previews never include them.</small></span></label>
        <div class="row"><span class="two"><b>Hosted by</b><small>This FluidGallery server. Hidden and deleted photos never show, even if they’re in the album.</small></span></div>
      </div>
      {#if share}
        <div class="sharelink"><input class="inp" readonly value={url} onfocus={(e) => e.currentTarget.select()} /><button class="btn" onclick={copy}><Icon name="copy" size={16} />Copy</button></div>
      {/if}
      <div class="row-end">
        {#if share}<button class="btn dan" onclick={stop}>Stop sharing</button>{/if}
        <span class="grow"></span>
        <button class="btn" onclick={onclose}>Done</button>
        <button class="btn pri" disabled={busy} onclick={save}><Icon name="link" size={16} />{share ? 'Update link' : 'Make link'}</button>
      </div>
    {/if}
  </div>
</div>
