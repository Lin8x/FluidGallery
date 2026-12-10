<script>
  import Icon from '../lib/Icon.svelte';
  import { api } from '../lib/api.js';
  import { app, confirm, errToast, prompt, refresh, setSetting, toast } from '../lib/store.svelte.js';
  import { plural } from '../lib/fmt.js';
  import { isDesktop } from '../lib/desktop.js';

  let data = $state({ device: {}, peers: [], invite: null });
  let mode = $state(null); // 'show' | 'enter'
  let url = $state('');
  let code = $state('');
  let busy = $state(false);
  let syncing = $state({});
  let now = $state(Date.now() / 1000);
  let tick;

  const when = (t) => (t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not yet');
  const ago = (t) => {
    const s = Date.now() / 1000 - t;
    return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : when(t);
  };

  async function load() {
    try {
      data = await api.links();
      if (data.invite && mode !== 'enter') mode = 'show';
    } catch (e) { errToast(e); }
  }
  $effect(() => {
    void app.rev;
    load();
    tick = setInterval(() => {
      now = Date.now() / 1000;
      if (mode === 'show') load();
    }, 2000);
    return () => clearInterval(tick);
  });
  const left = $derived(data.invite ? Math.max(0, Math.round(data.invite.expires - now)) : 0);
  $effect(() => {
    if (mode === 'show' && data.invite && left === 0) data.invite = null;
  });

  async function showCode() {
    mode = 'show';
    try { data.invite = await api.invite(); } catch (e) { errToast(e); mode = null; }
  }
  async function cancel() {
    await api.cancelInvite().catch(() => {});
    data.invite = null;
    mode = null;
  }
  async function join(e) {
    e.preventDefault();
    busy = true;
    try {
      const p = await api.join(url, code);
      toast(`Linked with ${p.name}. Syncing…`);
      url = code = '';
      mode = null;
      setTimeout(load, 1500);
      setTimeout(refresh, 3000);
    } catch (err) { errToast(err); }
    busy = false;
  }
  async function rename() {
    const n = await prompt('Name this device', data.device.name, 'Save', 'Like “Living room server” or “Dana’s laptop”');
    if (!n) return;
    await setSetting('device_name', n);
    load();
  }
  async function edit(p, change) {
    try { await api.editLink(p.id, change); load(); } catch (e) { errToast(e); load(); }
  }
  async function renamePeer(p) {
    const n = await prompt('Name', p.name, 'Save');
    if (n) edit(p, { name: n });
  }
  async function sync(p) {
    syncing[p.id] = true;
    try {
      const r = await api.syncLink(p.id);
      const bits = [r.received && plural(r.received, 'change') + ' received', r.sent && plural(r.sent, 'change') + ' sent', r.filesSaved && plural(r.filesSaved, 'file') + ' saved here', r.filesSent && plural(r.filesSent, 'file') + ' sent'].filter(Boolean);
      toast(bits.length ? `Synced: ${bits.join(', ')}` : 'Already up to date');
      if (r.received || r.filesSaved) refresh();
    } catch (e) { errToast(e); }
    syncing[p.id] = false;
    load();
  }
  async function unlink(p) {
    if (!(await confirm(`Unlink ${p.name}?`, 'Changes stop syncing both ways. Photos already copied stay where they are. To link again, use a new code.', 'Unlink', true))) return;
    try { await api.unlink(p.id); load(); } catch (e) { errToast(e); }
  }
</script>

<div class="settings">
  <p class="lead">Linked devices keep favorites, hidden items, albums, date fixes and Recently deleted the same everywhere. You can also have photos and videos copied between them. Everything sent between devices is encrypted with a key only the two devices know.</p>

  <section>
    <h3>This device</h3>
    <div class="rows">
      <div class="row"><Icon name={isDesktop ? 'devices' : 'server'} /><span class="grow">{data.device.name}<br /><small class="muted">Other devices see this name</small></span><button class="btn sm ghost" onclick={rename}>Rename</button></div>
    </div>
  </section>

  <section>
    <h3>Linked devices</h3>
    <div class="rows">
      {#each data.peers as p (p.id)}
        <div class="row peer">
          <Icon name="devices" />
          <span class="grow"><b>{p.name}</b><br />
            <small class="muted">{#if p.lastError}<span class="warnt">Last try failed: {p.lastError}</span>{:else}Synced {p.lastSync ? ago(p.lastSync) : 'not yet'}{p.dials ? ` · ${p.url}` : ' · connects to this device'}{/if}</small></span>
          {#if p.dials}<button class="btn sm" disabled={syncing[p.id]} onclick={() => sync(p)}><Icon name="refresh" size={16} />{syncing[p.id] ? 'Syncing…' : 'Sync now'}</button>{/if}
          <button class="ib" aria-label="Rename {p.name}" onclick={() => renamePeer(p)}><Icon name="edit" size={18} /></button>
          <button class="btn sm ghost" onclick={() => unlink(p)}>Unlink</button>
        </div>
        <label class="row sub"><span class="grow">Send my photos and videos to {p.name}<br /><small class="muted">Not hidden items or Recently deleted. {p.name} has to choose to save them too.</small></span>
          <input type="checkbox" class="sw" checked={p.send} onchange={(e) => edit(p, { send: e.target.checked })} /></label>
        <label class="row sub"><span class="grow">Save {p.name}’s photos and videos here<br /><small class="muted">They go to a “From devices” folder in your library.</small></span>
          <input type="checkbox" class="sw" checked={p.save} onchange={(e) => edit(p, { save: e.target.checked })} /></label>
        {#if p.note}<div class="row sub warn">{p.note}</div>{/if}
      {/each}
      {#if !data.peers.length}<div class="row muted">No linked devices yet.</div>{/if}
    </div>
  </section>

  <section>
    <h3>Link a device</h3>
    <div class="rows">
      {#if mode === 'show' && data.invite}
        <div class="row col center">
          <span>On the other device, open Devices, choose <b>Enter a code</b> and type:</span>
          <div class="code" aria-live="polite">{data.invite.code}</div>
          <small class="muted">With this device’s address{isDesktop ? '' : `, like ${location.origin}`}. The code works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} more.</small>
          <div><button class="btn sm ghost" onclick={cancel}>Cancel</button></div>
        </div>
      {:else if mode === 'enter'}
        <form class="row col" onsubmit={join}>
          <label class="fld">Address of the other device<input class="inp" bind:value={url} placeholder="http://192.168.1.20:8787" autocomplete="off" spellcheck="false" required /></label>
          <label class="fld">Code it shows<input class="inp mono" bind:value={code} placeholder="XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" required maxlength="20" /></label>
          <div class="row-end"><button type="button" class="btn sm ghost" onclick={() => (mode = null)}>Cancel</button><button class="btn sm pri" disabled={busy}>{busy ? 'Linking…' : 'Link'}</button></div>
        </form>
      {:else}
        <div class="row">
          <span class="grow">The device that’s always on, like a home server, shows a code. The other one enters it.{#if isDesktop}<br /><small class="muted">This app is only reachable from this computer, so enter a code from your server here.</small>{/if}</span>
          {#if !isDesktop}<button class="btn sm" onclick={showCode}><Icon name="qr" size={16} />Show a code</button>{/if}
          <button class="btn sm pri" onclick={() => (mode = 'enter')}><Icon name="key" size={16} />Enter a code</button>
        </div>
      {/if}
    </div>
  </section>
</div>

<style>
  .rows .row.sub { padding-left: 52px; }
  .peer .grow { flex: 1 1 220px; }
  .center { justify-items: center; text-align: center; }
  .code { font: 650 30px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .08em; padding: 8px 0; user-select: all; }
  .fld { display: grid; gap: 6px; font-size: 13px; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; }
  .warnt { color: var(--warn); }
</style>
