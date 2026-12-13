<script>
  import Icon from '../lib/Icon.svelte';
  import Lock from '../lib/Lock.svelte';
  import Updates from '../lib/Updates.svelte';
  import { api } from '../lib/api.js';
  import { app, confirm, errToast, loadStatus, prompt, refresh, setSetting, toast } from '../lib/store.svelte.js';
  import { bytes, plural } from '../lib/fmt.js';
  import { isDesktop, isAndroid, pickFolder } from '../lib/desktop.js';

  /** What makes video previews and removes a video's details here, in words for this device. */
  function videoTools(ffmpeg) {
    if (ffmpeg) return isDesktop ? 'Uses FFmpeg on this computer. Works for every video.' : 'Uses FFmpeg on the server. Works for every video.';
    if (isAndroid) return 'Made on this phone. Details can be removed from MP4 and MOV videos, the kinds phones record.';
    const where = isDesktop ? 'in the app' : 'in your browser';
    return `Previews are made ${where}. Without FFmpeg, details can be removed from MP4 and MOV videos only.`;
  }

  let folders = $state([]);
  let setPin = $state(false);
  let policy = $state({ free: 3, base: 30, mult: 2, max: 3600 });
  const s = $derived(app.settings);
  const st = $derived(app.status || {});

  $effect(() => {
    void app.rev;
    api.folders().then((f) => (folders = f)).catch(errToast);
    api.lock().then((l) => (policy = l.policy)).catch(() => {});
  });

  async function addFolder() {
    let p = isDesktop ? await pickFolder() : undefined;
    if (p === undefined) p = await prompt('Add a folder', '', 'Add', isAndroid ? 'Full path of a folder on this phone, like /storage/emulated/0/DCIM' : 'Full path of a folder on the server, like /photos');
    if (!p) return;
    try {
      await api.addFolder(p);
      toast('Folder added. Looking for photos and videos…');
      refresh();
    } catch (e) { errToast(e); }
  }
  async function removeFolder(f) {
    if (!(await confirm('Stop including this folder?', `${f}\n\nIts photos leave the library. Nothing on disk is deleted.`, 'Remove folder', true))) return;
    try { await api.removeFolder(f); refresh(); } catch (e) { errToast(e); }
  }
  async function scan() {
    try {
      const r = await api.scan();
      toast(r.started ? 'Checking your folders for new photos…' : 'Already checking');
      setTimeout(loadStatus, 1500);
    } catch (e) { errToast(e); }
  }
  let ai = $state(null);
  $effect(() => {
    void app.rev;
    if (app.status?.ai) api.ai().then((a) => (ai = a)).catch(() => {});
  });
  $effect(() => {
    if (ai?.phase !== 'downloading') return;
    const t = setInterval(() => api.ai().then((a) => { ai = a; if (a.phase !== 'downloading') loadStatus(); }), 1500);
    return () => clearInterval(t);
  });
  async function setAi(on) {
    if (on && !(await confirm('Turn on People and background removal?', `FluidGallery downloads its face and subject models once (${bytes(ai?.size || 0)}). Everything then runs on this device. No photo or face leaves it.`, 'Turn on'))) {
      ai = { ...ai };
      return;
    }
    if (!on && !(await confirm('Turn off AI features?', 'Found faces and the names you gave people are forgotten. Your photos are not touched.', 'Turn off', true))) {
      ai = { ...ai };
      return;
    }
    try { ai = await api.setAi(on); await loadStatus(); } catch (e) { errToast(e); }
  }
  async function removeModels() {
    try { ai = await api.setAi(false, true); toast('Models deleted'); } catch (e) { errToast(e); }
  }
  async function savePolicy() {
    try {
      await api.saveSettings({ lock_policy: policy });
      toast('Saved');
    } catch (e) { errToast(e); }
  }
  const waitText = (n) => {
    const w = n < policy.free ? 0 : Math.min(policy.max || Infinity, policy.base * policy.mult ** (n - policy.free));
    return w === 0 ? 'no wait' : w >= 3600 ? `${(w / 3600).toFixed(w % 3600 ? 1 : 0)} h` : w >= 60 ? `${Math.round(w / 60)} min` : `${w} s`;
  };
  async function signOut() {
    await api.logout().catch(() => {});
    location.reload();
  }
  async function lockNow() {
    await api.relock().catch(() => {});
    app.unlocked = false;
    toast('Hidden items locked');
    loadStatus();
  }
</script>

{#if setPin}
  <Lock mode="set" onDone={() => { setPin = false; toast('PIN saved. Hidden items now need it.'); }} onCancel={() => (setPin = false)} />
{:else}
  <div class="settings">
    <section>
      <h3>Library</h3>
      <div class="rows">
        {#each folders as f}
          <div class="row"><Icon name="folder" /><span class="grow path">{f}</span><button class="btn sm ghost" onclick={() => removeFolder(f)}>Remove</button></div>
        {/each}
        {#if !folders.length}<div class="row muted">No folders yet. Add the folders where your photos and videos are.</div>{/if}
        <div class="row">
          <button class="btn sm" onclick={addFolder}><Icon name="plus" size={16} />Add folder</button>
          <button class="btn sm ghost" onclick={scan} disabled={st.scanning}><Icon name="refresh" size={16} />{st.scanning ? 'Checking…' : 'Check for new photos'}</button>
          <span class="grow"></span>
          {#if st.lastScan}<small class="muted">Last check: {plural(st.lastScan.seen, 'file')}{st.lastScan.added ? `, ${st.lastScan.added} new` : ''}{st.lastScan.missing ? `, ${st.lastScan.missing} gone` : ''}</small>{/if}
        </div>
        {#if st.lastScan?.errors?.length}<div class="row warn">{plural(st.lastScan.errors.length, 'file')} couldn’t be read: {st.lastScan.errors.slice(0, 3).join('; ')}</div>{/if}
        <label class="row"><span class="grow">Keep larger saved previews<br /><small class="muted">Shows photos in more detail when the original isn’t on this device. Uses more space.</small></span>
          <select class="inp sel" value={s.preview_size || 'small'} onchange={(e) => setSetting('preview_size', e.target.value)}>
            <option value="small">Small (grid only)</option><option value="large">Large (full screen)</option>
          </select></label>
      </div>
    </section>

    <section>
      <h3>Appearance</h3>
      <div class="rows">
        <div class="row"><span class="grow">Theme</span>
          <div class="seg">
            {#each [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as [k, l]}<button class:on={(s.theme || 'system') === k} onclick={() => setSetting('theme', k)}>{l}</button>{/each}
          </div></div>
        <label class="row"><span class="grow">Accent color</span><input type="color" value={s.accent || '#0b62f5'} onchange={(e) => setSetting('accent', e.target.value)} /></label>
      </div>
    </section>

    <section>
      <h3>Privacy</h3>
      <div class="rows">
        <label class="row"><span class="grow">Remove location, camera and dates when sharing or downloading<br /><small class="muted">Pixels aren’t changed. Rotation and colors are kept.</small></span>
          <input type="checkbox" class="sw" checked={s.strip_on_share !== false} onchange={(e) => setSetting('strip_on_share', e.target.checked)} /></label>
        <div class="row"><span class="grow">PIN for Hidden<br /><small class="muted">{st.lockSet ? 'Hidden items need your PIN.' : 'Hidden items are out of the way but not locked.'}</small></span>
          <button class="btn sm" onclick={() => (setPin = true)}>{st.lockSet ? 'Change PIN' : 'Set a PIN'}</button>
          {#if st.lockSet && app.unlocked}<button class="btn sm ghost" onclick={lockNow}><Icon name="lock" size={16} />Lock now</button>{/if}
        </div>
        {#if st.lockSet}
          <div class="row col">
            <span>Wrong tries {#if !app.unlocked}<small class="muted">(unlock Hidden to change)</small>{/if}</span>
            <div class="lo">
              <label>Free tries <input class="inp" type="number" min="1" max="20" bind:value={policy.free} disabled={!app.unlocked} /></label>
              <label>First wait (s) <input class="inp" type="number" min="1" max="86400" bind:value={policy.base} disabled={!app.unlocked} /></label>
              <label>Then × <input class="inp" type="number" min="1" max="10" bind:value={policy.mult} disabled={!app.unlocked} /></label>
              <label>Longest wait (s, 0 = none) <input class="inp" type="number" min="0" max="604800" bind:value={policy.max} disabled={!app.unlocked} /></label>
            </div>
            <small class="muted">After {policy.free} wrong: {waitText(policy.free)}, then {waitText(policy.free + 1)}, {waitText(policy.free + 2)}, {waitText(policy.free + 5)}…</small>
            <div><button class="btn sm" onclick={savePolicy} disabled={!app.unlocked}>Save</button></div>
          </div>
        {/if}
      </div>
    </section>

    {#if st.ai && ai}
      <section>
        <h3>AI features</h3>
        <div class="rows">
          <label class="row"><span class="grow">People and background removal<br /><small class="muted">Finds faces to group photos by person, and cuts out the subject in the editor. Runs only on this device. One-time download of {bytes(ai.size)}.</small></span>
            <input type="checkbox" class="sw" checked={ai.on} onchange={(e) => setAi(e.target.checked)} /></label>
          {#if ai.on}
            <div class="row"><span class="grow muted">
              {#if ai.phase === 'downloading'}<span class="spin sm"></span> Downloading · {bytes(ai.downloaded)} of {bytes(ai.size)}
              {:else if ai.phase === 'error'}<span class="warn">Couldn’t get ready: {ai.error}</span>
              {:else if ai.pending}Looking for faces · {plural(ai.pending, 'photo')} to go
              {:else}Ready{/if}
            </span>{#if ai.phase === 'error'}<button class="btn sm" onclick={() => setAi(true)}>Try again</button>{/if}</div>
          {:else if ai.phase === 'off' && ai.downloaded}
            <div class="row"><span class="grow muted">The models are still on this device ({bytes(ai.downloaded)}).</span><button class="btn sm ghost" onclick={removeModels}>Delete them</button></div>
          {/if}
        </div>
      </section>
    {/if}

    <section>
      <h3>Recently deleted</h3>
      <div class="rows">
        <label class="row"><span class="grow">Delete for good after</span>
          <select class="inp sel" value={String(s.trash_days ?? 30)} onchange={(e) => setSetting('trash_days', Number(e.target.value))}>
            {#each [[7, '7 days'], [30, '30 days'], [60, '60 days'], [90, '90 days'], [0, 'Never (empty it yourself)']] as [d, l]}<option value={String(d)}>{l}</option>{/each}
          </select></label>
      </div>
    </section>

    <section>
      <h3>About</h3>
      <div class="rows">
        <div class="row"><span class="two">FluidGallery {st.version}{#if st.stats}<small class="muted">{plural(st.stats.items, 'item')} · {bytes(st.stats.bytes)}</small>{/if}</span></div>
        <div class="row"><span class="two">Video previews and sharing videos without details<small class="muted">{videoTools(st.ffmpeg)}</small></span></div>
        {#if st.readOnly}<div class="row warn">This server is read-only: files on disk are never changed or deleted.</div>{/if}
        {#if st.auth && !isDesktop}<div class="row"><span class="grow">Signed in</span><button class="btn sm ghost" onclick={signOut}>Sign out</button></div>{/if}
      </div>
    </section>

    <Updates />
  </div>
{/if}
