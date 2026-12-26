<script>
  import Icon from '../lib/Icon.svelte';
  import Lock from '../lib/Lock.svelte';
  import VaultSetup from '../lib/VaultSetup.svelte';
  import PrivacyLocks from '../lib/PrivacyLocks.svelte';
  import DecoyBuilder from '../lib/DecoyBuilder.svelte';
  import { api } from '../lib/api.js';
  import { app, confirm, errToast, go, iconId, iconSrc, setAppIcon, loadSettings, loadStatus, LOOKS, refresh, setSetting, setSettings, SURF, toast, isOffline, setOffline } from '../lib/store.svelte.js';
  import { bytes, plural } from '../lib/fmt.js';
  import FolderChecklist from '../lib/FolderChecklist.svelte';
  import { isDesktop, isAndroid } from '../lib/desktop.js';
  import { layout } from '../lib/layout.svelte.js';
  import { APP_ICONS } from '../lib/app-icons.js';

  // What switching the app icon reaches here, and what it can't.
  const iconNote = isAndroid
    ? 'Changes on your home screen in a few seconds. Some home screens drop the app when its icon changes; it’s still in the app list.'
    : !isDesktop
      ? 'Changes the browser tab and the logo in here. Browsers don’t let an installed web app switch its icon, so that one stays the same.'
      : /Windows/.test(navigator.userAgent)
        ? 'Changes the window and the taskbar. Windows doesn’t let apps switch their Start menu or pinned icon, so those stay the same.'
        : 'Changes the window, the dock and the app menu. The dock and menu may show the old one until you sign in again.';

  /** What makes video previews and removes a video's details here, in words for this device. */
  function videoTools(ffmpeg) {
    if (ffmpeg) return isDesktop ? 'Uses FFmpeg on this computer. Works for every video.' : 'Uses FFmpeg on the server. Works for every video.';
    if (isAndroid) return 'Made on this phone. Details can be removed from MP4 and MOV videos, the kinds phones record.';
    const where = isDesktop ? 'in the app' : 'in your browser';
    return `Previews are made ${where}. Without FFmpeg, details can be removed from MP4 and MOV videos only.`;
  }

  let { sub = null } = $props();
  // List and detail side by side when there's room for both; one at a time otherwise.
  const two = $derived(layout.panes >= 2);
  const page = $derived(sub || (two ? 'appearance' : null));
  const openSection = $derived(page === 'decoy' ? 'privacy' : page);
  const TITLES = { appearance: 'Appearance and themes', library: 'Library and folders', smart: 'Smart features', privacy: 'Privacy and security', decoy: 'Decoy photos' };
  const SWATCH = ['#0b62f5', '#0e8fa3', '#12a383', '#1f8a4c', '#c27c00', '#e0603a', '#e5484d', '#d14b7f', '#7b4fe0', '#4b5563'];
  const lookSwatch = (l) => (l[3] === 'oled' ? '#000' : l[3] === 'tinted' ? `color-mix(in srgb,${l[2]} 18%,#fff)` : SURF[l[3]] ? `color-mix(in srgb,${SURF[l[3]]} 22%,#fff)` : '#eef0f3');
  function pickLook(l) {
    setSettings({ look: l[0], accent: l[2], surface: l[3] === 'oled' ? 'neutral' : l[3], oled: l[3] === 'oled', ...(l[3] === 'oled' ? { theme: 'dark' } : {}) });
  }
  function resetLook() {
    setSettings({ look: 'fluid', accent: '', surface: 'neutral', oled: false, radius: '', theme: 'system' });
  }
  const lookName = $derived(s.look === 'custom' ? 'Custom' : (LOOKS.find((l) => l[0] === (s.look || 'fluid')) || LOOKS[0])[1]);
  const themeName = $derived({ system: 'matches system', light: 'light', dark: 'dark' }[s.theme || 'system']);
  let folders = $state([]);
  let hiddenFolders = $state([]);
  let vaultMode = $state(null);
  let setPin = $state(false);
  let policy = $state({ free: 3, base: 30, mult: 2, max: 3600 });
  const s = $derived(app.settings);
  const st = $derived(app.status || {});

  $effect(() => {
    void app.rev;
    api.folders().then((f) => (folders = f)).catch(errToast);
    api.hiddenFolders().then((f) => (hiddenFolders = f)).catch(() => {});
    api.lock().then((l) => (policy = l.policy)).catch(() => {});
  });

  async function showFolder(p) {
    try {
      await api.showFolder(p);
      toast('That folder shows in your library again');
      loadStatus();
      refresh();
    } catch (e) { errToast(e); }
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
  // Export, import and reset of preferences. Locks, backups and devices aren't included.
  const NOT_EXPORTED = /^(lock_|backup_|sync_|ai_)|^(device_id|default_folders|shares|salt|onboarded)$/;
  function exportSettings() {
    const out = Object.fromEntries(Object.entries(app.settings || {}).filter(([k]) => !NOT_EXPORTED.test(k)));
    const blob = new Blob([JSON.stringify({ fluidgallery: 'settings', version: 1, settings: out }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fluidgallery-settings.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Settings exported');
  }
  async function importSettings(e) {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const p = j?.fluidgallery === 'settings' ? j.settings : null;
      if (!p || typeof p !== 'object') return toast('That file isn’t a FluidGallery settings file');
      const clean = Object.fromEntries(Object.entries(p).filter(([k]) => /^[a-z0-9_]{1,40}$/.test(k) && !NOT_EXPORTED.test(k)));
      if (!(await confirm('Import these settings?', `${Object.keys(clean).length} settings from the file replace the ones here.`, 'Import'))) return;
      await setSettings(clean);
      toast('Settings imported');
    } catch (err) { errToast(err); }
  }
  async function resetAll() {
    if (!(await confirm('Reset all settings?', 'Looks, layout and preferences go back to how they were at the start. Your photos, albums, people, PIN, backups and linked devices stay.', 'Reset', true))) return;
    try {
      await api.resetSettings();
      await loadSettings();
      localStorage.removeItem('fg-info');
      toast('Settings reset');
    } catch (err) { errToast(err); }
  }
</script>

{#snippet nav(href, color, icon, title, small)}
  <a class="row nav-row" class:on={two && href === `#/settings/${openSection}`} aria-current={two && href === `#/settings/${openSection}` ? 'page' : undefined} {href}><span class="stile" style="--c:{color}"><Icon name={icon} size={18} /></span><span class="two"><b>{title}</b>{#if small}<small class="muted">{small}</small>{/if}</span><span class="chev"><Icon name="right" size={18} /></span></a>
{/snippet}

{#snippet index()}
  <div class="settings narrow">
    <section>
      <h3>General</h3>
      <div class="rows">
        {@render nav('#/settings/appearance', '#7b4fe0', 'palette', 'Appearance and themes', `${lookName} · ${themeName}`)}
        {@render nav('#/settings/library', '#0b62f5', 'folder', 'Library and folders', folders.length ? plural(folders.length, 'watched folder') : 'No folders yet')}
        {#if st.ai}{@render nav('#/settings/smart', '#d46aa0', 'sparkle', 'Smart features', ai?.on ? 'On, on this device only' : 'Off')}{/if}
      </div>
    </section>
    <section>
      <h3>Privacy and data</h3>
      <div class="rows">
        {@render nav('#/settings/privacy', '#1f9d55', 'shield', 'Privacy and security', st.lockSet ? st.encrypted ? 'Hidden is locked and encrypted' : 'Hidden is locked' : 'Hidden, sharing, recently deleted')}
        {@render nav('#/backups', '#0e9fb0', 'cloudok', 'Backup and free up space', 'Destinations, schedule, restore')}
        {@render nav('#/devices', '#e0603a', 'devices', 'Devices and transfer', 'Link and sync your devices')}
      </div>
    </section>
    <section>
      <div class="rows">
        {@render nav('#/about', '#5b616b', 'info', 'About and updates', `FluidGallery ${st.version || ''}`)}
      </div>
    </section>
    <section>
      <h3>Your settings</h3>
      <div class="rows">
        <button class="row nav-row" onclick={exportSettings}><span class="stile" style="--c:#0b62f5"><Icon name="download" size={18} /></span><span class="two"><b>Export settings</b><small class="muted">A small file with your look, layout and preferences. No PINs, passwords or keys.</small></span><span class="chev"><Icon name="right" size={18} /></span></button>
        <label class="row nav-row"><span class="stile" style="--c:#1f9d55"><Icon name="upload" size={18} /></span><span class="two"><b>Import settings</b><small class="muted">From a file exported on another device</small></span><span class="chev"><Icon name="right" size={18} /></span><input type="file" accept=".json,application/json" hidden onchange={importSettings} /></label>
        <button class="row nav-row" onclick={resetAll}><span class="stile" style="--c:#e5484d"><Icon name="refresh" size={18} /></span><span class="two"><b>Reset settings</b><small class="muted">Everything back to how it was at the start. Your photos, albums, people, PIN, backups and linked devices stay.</small></span><span class="chev"><Icon name="right" size={18} /></span></button>
      </div>
    </section>
    <section>
      <h3>Help</h3>
      <div class="rows">
        <button class="row nav-row" onclick={async () => { localStorage.removeItem('fg-onboarded'); sessionStorage.setItem('fg-replay', '1'); await setSetting('onboarded', false); location.reload(); }}><span class="stile" style="--c:#5b616b"><Icon name="sparkle" size={18} /></span><span class="two"><b>Replay the welcome tour</b><small class="muted">The intro from the first start</small></span><span class="chev"><Icon name="right" size={18} /></span></button>
        {#if st.auth && !isDesktop}<div class="row"><span class="two"><b>Signed in</b><small class="muted">On this browser</small></span><button class="btn sm ghost" onclick={signOut}>Sign out</button></div>{/if}
      </div>
    </section>
  </div>
{/snippet}

{#snippet detail()}
  <div class="settings narrow">
    <div>{#if !two || page === 'decoy'}<button class="btn ghost back" onclick={() => go(page === 'decoy' ? 'settings/privacy' : 'settings')}><Icon name="left" /> {page === 'decoy' ? 'Privacy and security' : 'Settings'}</button>{/if}<h2 class="sub-t">{TITLES[page] || 'Settings'}</h2></div>

  {#if page === 'appearance'}
    <section>
      <h3>Mode</h3>
      <div class="rows">
        <div class="row"><span class="grow">Light or dark</span>
          <div class="seg">
            {#each [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as [k, l]}<button class:on={(s.theme || 'system') === k} onclick={() => setSetting('theme', k)}>{l}</button>{/each}
          </div></div>
      </div>
    </section>
    <section>
      <h3>Theme</h3>
      <div class="rows">
        <div class="row"><div class="looks">
          {#each LOOKS as l}
            <button class="look" class:on={(s.look || 'fluid') === l[0]} onclick={() => pickLook(l)}><span class="lk" style="--a:{l[2]};--s:{lookSwatch(l)}"><i></i></span>{l[1]}</button>
          {/each}
          <button class="look" class:on={s.look === 'custom'} onclick={() => setSetting('look', 'custom')}><span class="lk custom" style="--a:{s.accent || '#0b62f5'}"><i></i></span>Custom</button>
        </div></div>
      </div>
    </section>
    <section>
      <h3>App icon</h3>
      <div class="rows">
        <div class="row"><div class="looks icons" role="radiogroup" aria-label="App icon">
          {#each APP_ICONS as [id, name]}
            <button class="look" class:on={iconId() === id} role="radio" aria-checked={iconId() === id} onclick={() => setAppIcon(id)}><img src={iconSrc(64, id)} alt="" width="64" height="64" />{name}</button>
          {/each}
        </div></div>
        <div class="row"><small class="muted">{iconNote}</small></div>
      </div>
    </section>
    <section>
      <h3>Your colors</h3>
      <div class="rows">
        <div class="row"><span class="two grow"><b>Accent</b><small class="muted">Buttons, links, selection</small></span>
          <input type="color" value={s.accent || '#0b62f5'} onchange={(e) => setSettings({ accent: e.target.value, look: 'custom' })} aria-label="Accent color" /></div>
        <div class="row"><div class="swatches">
          {#each SWATCH as c}<button style="background:{c}" class:on={(s.accent || '#0b62f5') === c} onclick={() => setSettings({ accent: c, look: 'custom' })} aria-label="Use {c}"></button>{/each}
        </div></div>
        <div class="row"><span class="grow"><b>Background</b></span>
          <div class="seg">
            {#each [['neutral', 'Neutral'], ['warm', 'Warm'], ['cool', 'Cool'], ['tinted', 'From accent']] as [k, l]}<button class:on={(s.surface || 'neutral') === k} onclick={() => setSettings({ surface: k, look: 'custom' })}>{l}</button>{/each}
          </div></div>
        <label class="row"><span class="two grow"><b>Pure black in dark mode</b><small class="muted">Saves battery on OLED screens</small></span>
          <input type="checkbox" class="sw" checked={!!s.oled} onchange={(e) => setSettings({ oled: e.target.checked, look: 'custom' })} /></label>
        <label class="row"><span class="two grow"><b>Corner roundness</b><small class="muted">{s.radius === '' || s.radius == null ? 14 : s.radius}px</small></span>
          <input type="range" min="0" max="24" value={s.radius === '' || s.radius == null ? 14 : s.radius} oninput={(e) => setSetting('radius', Number(e.target.value))} style="max-width:200px" /></label>
        <div class="row"><span class="grow muted">Back to the FluidGallery look</span><button class="btn sm ghost" onclick={resetLook}>Reset to defaults</button></div>
      </div>
    </section>
    <section>
      <h3>Accessibility</h3>
      <div class="rows">
        <div class="row"><span class="two grow"><b>Text size</b><small class="muted">Makes text, buttons and thumbnails bigger together</small></span>
          <div class="seg">
            {#each [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']] as [k, l]}<button class:on={(s.text_size || 'normal') === k} onclick={() => setSetting('text_size', k)}>{l}</button>{/each}
          </div></div>
        <div class="row"><span class="two grow"><b>Motion</b><small class="muted">Reduce turns off animations and smooth scrolling</small></span>
          <div class="seg">
            {#each [['system', 'Like my device'], ['reduce', 'Reduce'], ['full', 'Full']] as [k, l]}<button class:on={(s.motion || 'system') === k} onclick={() => setSetting('motion', k)}>{l}</button>{/each}
          </div></div>
      </div>
    </section>

  {:else if page === 'library'}
    <section>
      <h3>Library</h3>
      <div class="rows">
        <div class="row col"><FolderChecklist askRemove onchange={(f) => (folders = f)} /></div>
        <div class="row">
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
      <h3>Videos</h3>
      <div class="rows">
        <label class="row"><span class="grow">Loop videos<br /><small class="muted">A video starts over when it ends, until you pause it or move on.</small></span>
          <input type="checkbox" class="sw" checked={s.loop_videos !== false} onchange={(e) => setSetting('loop_videos', e.target.checked)} /></label>
        <label class="row"><span class="grow">Hold to speed up<br /><small class="muted">Press and hold the left or right side of a video. It goes back to normal when you let go.</small></span>
          <select class="inp sel" value={String(s.hold_speed ?? 2)} onchange={(e) => setSetting('hold_speed', Number(e.target.value))}>
            {#each [[0, 'Off'], [1.5, '1.5×'], [2, '2×'], [3, '3×'], [4, '4×']] as [k, l]}<option value={String(k)}>{l}</option>{/each}
          </select></label>
      </div>
    </section>

    <section>
      <h3>Hidden folders</h3>
      <div class="rows">
        {#each hiddenFolders as f}
          <div class="row"><Icon name="eyeoff" /><span class="grow path"><a href={`#/folders?path=${encodeURIComponent(f)}`}>{f}</a></span><button class="btn sm ghost" onclick={() => showFolder(f)}>Show</button></div>
        {/each}
        <div class="row"><small class="muted grow">{hiddenFolders.length ? 'These folders, and every folder inside them, stay out of your library, search, albums and places. Nothing on disk changes.' : 'No hidden folders. To keep a folder, and every folder inside it, out of your library, open it in Folders and choose Hide from library.'}</small>
          <a class="btn sm ghost" style="text-decoration:none" href="#/folders"><Icon name="folder" size={16} />Open Folders</a></div>
      </div>
    </section>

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
      <h3>Videos</h3>
      <div class="rows">
        <div class="row"><span class="two">Video previews and sharing videos without details<small class="muted">{videoTools(st.ffmpeg)}</small></span></div>
        {#if st.readOnly}<div class="row warn">This server is read-only: files on disk are never changed or deleted.</div>{/if}
      </div>
    </section>

  {:else if page === 'privacy'}
    <section>
      <h3>Network</h3>
      <div class="rows">
        <label class="row"><span class="grow">Offline mode (kill switch)<br /><small class="muted">Blocks every connection FluidGallery makes by itself: backups to servers and cloud services, device sync, model downloads and update checks. Backups to folders on this device keep working.</small></span>
          <input type="checkbox" class="sw" checked={isOffline()} onchange={(e) => setOffline(e.target.checked)} /></label>
      </div>
    </section>
    <section>
      <h3>Privacy</h3>
      <div class="rows">
        <label class="row"><span class="grow">Remove location, camera and dates when sharing or downloading<br /><small class="muted">Pixels aren’t changed. Rotation and colors are kept.</small></span>
          <input type="checkbox" class="sw" checked={s.strip_on_share !== false} onchange={(e) => setSetting('strip_on_share', e.target.checked)} /></label>
        <div class="row"><span class="grow">PIN or password for Hidden<br /><small class="muted">{st.lockSet ? 'Hidden items need it to open.' : 'Hidden items are out of the way but not locked.'}</small></span>
          <button class="btn sm" onclick={() => (setPin = true)}>{st.lockSet ? 'Change' : 'Set up'}</button>
          {#if st.lockSet && app.unlocked}<button class="btn sm ghost" onclick={lockNow}><Icon name="lock" size={16} />Lock now</button>{/if}
        </div>
        <div class="row"><span class="grow">Encrypt hidden items<br /><small class="muted">{st.encrypted ? 'On. Hidden photos and videos are encrypted on this device, and other gallery apps can’t see them.' : 'Off. Other gallery apps and file managers can still open hidden photos.'}</small></span>
          {#if st.encrypted}<button class="btn sm ghost" onclick={() => (vaultMode = 'newkey')}>New recovery key</button>
          {:else}<button class="btn sm" disabled={st.readOnly} onclick={() => (vaultMode = 'setup')}>Turn on</button>{/if}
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

    <PrivacyLocks />

  {:else if page === 'decoy'}
    <DecoyBuilder />

  {:else if page === 'smart'}
    {#if !st.ai || !ai}
      <p class="lead">Smart features aren’t available here.</p>
    {:else}
      <section>
        <h3>On this device</h3>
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

  {/if}
  </div>
{/snippet}

{#if vaultMode}<VaultSetup mode={vaultMode} onDone={() => (vaultMode = null)} />{/if}
{#if setPin}
  <Lock mode="set" onDone={() => { setPin = false; toast('Saved. Hidden items now need it.'); }} onCancel={() => (setPin = false)} />
{:else if two}
  <!-- Wide enough for both: the list of settings beside the open page, as on a tablet. -->
  <div class="split">
    <div class="split-list">{@render index()}</div>
    <div class="split-detail">{@render detail()}</div>
  </div>
{:else if !sub}
{@render index()}
{:else}
{@render detail()}
{/if}

