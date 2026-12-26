<script>
  // Settings › Privacy: app lock, decoy and panic PINs, and the hidden leak check.
  import Icon from './Icon.svelte';
  import Lock from './Lock.svelte';
  import { api } from './api.js';
  import { app, ask, confirm, errToast, go, loadStatus, secret, toast } from './store.svelte.js';
  import { plural } from './fmt.js';

  let s = $state(null);
  let unlocking = $state(false);
  let leaks = $state(null);
  const st = $derived(app.status || {});
  // Changes need the PIN: Hidden unlocked, or the app unlocked with the real PIN.
  const proven = $derived(!!st.lockSet && (app.unlocked || !!st.appLock));

  async function load() {
    try { s = await api.appState(); } catch (e) { errToast(e); }
  }
  $effect(() => { void app.rev; void st.lockSet; load(); });

  async function save(p, msg) {
    try {
      await api.setApp(p);
      await load();
      await loadStatus();
      if (msg) toast(msg);
    } catch (e) { errToast(e); }
  }
  async function newPin(kind) {
    const name = kind === 'decoy' ? 'decoy PIN' : 'panic PIN';
    // It's typed where the real one is, so it has to fit there.
    const digits = (await api.lock().catch(() => ({}))).kind !== 'password';
    const a = await secret(`Choose a ${name}`, 'Next', `${digits ? 'At least 4 digits' : 'At least 4 digits, or 8 characters'}. It must be different from your real one.`);
    if (a == null) return;
    if (digits && !/^\d+$/.test(a)) return toast('Use only digits: your lock screen shows a number pad.');
    const b = await secret('Enter it again', 'Save');
    if (b == null) return;
    if (a !== b) return toast('Those didn’t match. Try again.');
    try {
      await api.setAppPin(kind, a);
      await load();
      toast(kind === 'decoy' ? 'Decoy PIN saved' : 'Panic PIN saved');
    } catch (e) { errToast(e); }
  }
  async function removePin(kind) {
    if (!(await confirm(`Turn off the ${kind} PIN?`, kind === 'decoy' ? 'The decoy photos you chose are kept for next time.' : 'Typing it will do nothing any more.', 'Turn off'))) return;
    try { await api.removeAppPin(kind); await load(); } catch (e) { errToast(e); }
  }
  async function panicHidden(on) {
    if (on && !(await confirm('Also delete hidden files?', 'With this on, the panic PIN deletes the files of your hidden photos and videos from this device for good, not just FluidGallery’s list of them. Backups aren’t touched.', 'Turn on', true))) return;
    save({ panic_hidden: on });
  }
  async function eraseAfter(n) {
    if (n && !(await confirm(`Erase after ${n} wrong tries?`, 'FluidGallery forgets this library (albums, people, previews, settings) after that many wrong PINs in a row. It warns 3 tries before. Your photo files and backups stay. Encrypted hidden photos can then only be opened with your recovery key.', 'Turn on', true))) return load();
    save({ erase_after: n });
  }
  async function leakCheck() {
    leaks = 'running';
    try { leaks = await api.leaks(); } catch (e) { leaks = null; errToast(e); }
  }
  const AFTER = [[0, 'Immediately'], [60, 'After 1 minute'], [300, 'After 5 minutes'], [900, 'After 15 minutes'], [-1, 'Only when the app starts']];
</script>

{#if unlocking}
  <Lock onDone={() => { unlocking = false; load(); }} onCancel={() => (unlocking = false)} />
{:else if s}
  <section>
    <h3>App lock</h3>
    <div class="rows">
      {#if !st.lockSet}
        <div class="row muted">Set a PIN or password above first. The app lock, decoy and panic PINs all build on it.</div>
      {:else if !proven}
        <div class="row"><span class="grow muted">Enter your PIN to change these.</span><button class="btn sm" onclick={() => (unlocking = true)}><Icon name="lock" size={16} />Enter PIN</button></div>
      {/if}
      <label class="row"><span class="two grow"><b>Lock the whole app</b><small class="muted">Asks for your PIN when FluidGallery opens and after you’ve been away.</small></span>
        <input type="checkbox" class="sw" checked={s.on} disabled={!proven} onchange={(e) => save({ on: e.target.checked }, e.target.checked ? 'App lock is on' : 'App lock is off')} /></label>
      {#if s.on}
        <div class="row"><span class="grow">Lock again</span>
          <select class="inp" style="width:auto" value={s.after} disabled={!proven} onchange={(e) => save({ after: Number(e.target.value) })}>{#each AFTER as [v, l]}<option value={v}>{l}</option>{/each}</select></div>
      {/if}
      <div class="row"><span class="two grow"><b>Erase after too many wrong tries</b><small class="muted">Off by default. Forgets this library, never your photo files or backups.</small></span>
        <select class="inp" style="width:auto" value={s.eraseAfter} disabled={!proven} onchange={(e) => eraseAfter(Number(e.target.value))}><option value={0}>Never</option>{#each [5, 10, 15, 20, 30] as n}<option value={n}>After {n} tries</option>{/each}</select></div>
    </div>
  </section>

  <section>
    <h3>Decoy PIN</h3>
    <div class="rows">
      <div class="row"><span class="two grow"><b>Decoy PIN</b><small class="muted">{s.decoy.set ? 'On. Typing it opens only the decoy photos. Hidden, albums, people, backups and devices look empty.' : 'Opens a harmless library of photos you choose, if someone makes you unlock.'}</small></span>
        {#if s.decoy.set}<button class="btn sm ghost" disabled={!proven} onclick={() => removePin('decoy')}>Turn off</button>{/if}
        <button class="btn sm" disabled={!proven} onclick={() => newPin('decoy')}>{s.decoy.set ? 'Change' : 'Set up'}</button></div>
      {#if s.decoy.set}
        <a class="row nav-row" href="#/settings/decoy"><span class="stile" style="--c:#d98a00"><Icon name="key" size={18} /></span><span class="two"><b>Decoy photos</b><small class="muted">{plural(s.decoy.count, 'photo')} · {{ random: 'random safe photos', hand: 'picked by hand', both: 'picked plus random' }[s.decoy.cfg.mode]}</small></span><span class="chev"><Icon name="right" size={18} /></span></a>
        <label class="row"><span class="two grow"><b>Always open in decoy mode</b><small class="muted">No PIN needed to see the decoy. To reach your real library, choose Lock now and type your real PIN.</small></span>
          <input type="checkbox" class="sw" checked={s.decoy.always} disabled={!proven || !s.on} onchange={(e) => save({ decoy_always: e.target.checked })} /></label>
        {#if !s.on}<div class="row warn">Turn on Lock the whole app for the decoy PIN to work.</div>{/if}
      {/if}
    </div>
  </section>

  <section>
    <h3>Panic PIN</h3>
    <div class="rows">
      <div class="row"><span class="two grow"><b>Panic PIN</b><small class="muted">{s.panic.set ? 'On. Typing it at any PIN prompt silently erases this library on this device.' : 'Typing it erases this library on this device, instantly and silently.'}</small></span>
        {#if s.panic.set}<button class="btn sm ghost" disabled={!proven} onclick={() => removePin('panic')}>Turn off</button>{/if}
        <button class="btn sm" disabled={!proven} onclick={() => newPin('panic')}>{s.panic.set ? 'Change' : 'Set up'}</button></div>
      {#if s.panic.set}
        <div class="row col"><small class="muted">It erases FluidGallery’s catalog, albums, people, previews, edit history, settings, backup settings and linked devices, and stops watching your folders, so the app opens empty. Your photo files stay, unless you turn on the option below. Encrypted hidden photos stay too, but then only your recovery key opens them.</small></div>
        <label class="row"><span class="two grow"><b>Also delete hidden photo files</b><small class="muted">Deletes the files of hidden photos and videos from this device for good.</small></span>
          <input type="checkbox" class="sw" checked={s.panic.hidden} disabled={!proven} onchange={(e) => panicHidden(e.target.checked)} /></label>
      {/if}
    </div>
  </section>

  {#if st.lockSet}
    <section>
      <h3>Hidden leak check</h3>
      <div class="rows">
        <div class="row"><span class="two grow"><b>Look for hidden photos outside FluidGallery</b><small class="muted">Checks where else your hidden items could be seen.</small></span>
          <button class="btn sm" disabled={!app.unlocked || leaks === 'running'} onclick={leakCheck}>{leaks === 'running' ? 'Checking…' : 'Check now'}</button></div>
        {#if !app.unlocked}<div class="row muted">Unlock Hidden first.</div>{/if}
        {#if leaks && leaks !== 'running'}
          {#each leaks.checks as c}
            <div class="row"><span class="dot" class:ok={c.ok} class:bad={!c.ok}>{c.ok ? '✓' : '!'}</span><span class="two grow"><b>{c.name}</b><small class="muted">{c.detail}</small></span></div>
          {/each}
        {/if}
      </div>
    </section>
  {/if}
{/if}
