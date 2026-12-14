<script>
  // The welcome tour on a first start (an empty library with no folders), as in the approved mockup.
  // Every step has a real choice; Skip or Done never shows it again (Settings → Help replays it).
  import Icon from './Icon.svelte';
  import { api } from './api.js';
  import { app, errToast, LOOKS, prompt, refresh, setSetting, setSettings } from './store.svelte.js';
  import { isDesktop, isAndroid, pickFolder } from './desktop.js';

  let { onDone } = $props();
  let i = $state(0);
  let folders = $state([]);
  api.folders().then((f) => (folders = f)).catch(() => {});
  const s = $derived(app.settings);
  const STEPS = ['welcome', 'private', 'library', 'look', 'done'];
  const k = $derived(STEPS[i]);
  const TILES = ['#7fb2ff', '#ffb36b', '#7ad1a8', '#c49bff', '#ff8fa3', '#6fd6e0'];

  async function addFolder() {
    let p;
    try { p = await pickFolder(undefined, { android: true }); } catch (e) { return errToast(e); }
    if (p === undefined) p = await prompt('Add a folder', '', 'Add', isAndroid ? 'Full path of a folder on this phone, like /storage/emulated/0/DCIM' : 'Full path of a folder on the server, like /photos');
    if (!p) return;
    try {
      await api.addFolder(p);
      folders = await api.folders();
      refresh();
    } catch (e) { errToast(e); }
  }
  async function removeFolder(f) {
    try {
      await api.removeFolder(f);
      folders = folders.filter((x) => x !== f);
      refresh();
    } catch (e) { errToast(e); }
  }
  const next = () => (i < STEPS.length - 1 ? i++ : onDone());
  function key(e) {
    if (app.dialog) return;
    if (e.key === 'Escape') onDone();
    else if (e.key === 'ArrowRight' && !e.target.closest('input')) next();
    else if (e.key === 'ArrowLeft' && i > 0 && !e.target.closest('input')) i--;
  }
</script>

<svelte:window onkeydown={key} />

<div class="onb" role="dialog" aria-modal="true" aria-label="Welcome to FluidGallery">
  <div class="ob-top">
    <span class="ob-step">{i + 1} of {STEPS.length}</span>
    {#if k !== 'done'}<button class="btn sm ghost" onclick={onDone}>Skip</button>{/if}
  </div>

  {#key i}
    <div class="ob-body">
      <div class="obv" aria-hidden="true">
        {#if k === 'welcome'}
          <div class="ob-float">{#each TILES as c, n}<i class="obt f{n}" style="background:linear-gradient(135deg,{c},color-mix(in srgb,{c} 55%,#123))"></i>{/each}</div>
          <img class="ob-logo" src="/icon.svg" alt="" width="120" height="120" />
        {:else if k === 'private'}
          <div class="ob-shield"><Icon name="shield" size={64} /></div>
          <div class="ob-chips">{#each ['No account', 'No ads', 'No tracking', 'Open source'] as c, n}<span class="chip" style="animation-delay:{0.3 + n * 0.15}s"><Icon name="check" size={14} />{c}</span>{/each}</div>
        {:else if k === 'library'}
          <div class="ob-grid">{#each Array(16) as _, n}<i class="obt" style="animation-delay:{n * 0.04}s;background:linear-gradient(135deg,{TILES[n % 6]},color-mix(in srgb,{TILES[(n + 2) % 6]} 60%,#123))"></i>{/each}</div>
        {:else if k === 'look'}
          <div class="ob-looks">{#each LOOKS.slice(0, 6) as l, n}<i style="--a:{l[2]};animation-delay:{n * 0.06}s"></i>{/each}</div>
        {:else}
          <img class="ob-logo" src="/icon.svg" alt="" width="110" height="110" />
        {/if}
      </div>

      <div class="ob-text">
        {#if k === 'welcome'}
          <h1>Welcome to FluidGallery</h1>
          <p>A fast, private home for your photos and videos. Open source, no ads, no tracking.</p>
        {:else if k === 'private'}
          <h1>Private by design</h1>
          <p>No account and nothing leaves {isDesktop || isAndroid ? 'this device' : 'your server'} unless you set up a backup or share something. Sharing leaves out location, camera and dates.</p>
          <div class="ob-ctl rows">
            <label class="row"><span class="grow">Remove details when sharing</span><input type="checkbox" class="sw" checked={s.strip_on_share !== false} onchange={(e) => setSetting('strip_on_share', e.target.checked)} /></label>
          </div>
        {:else if k === 'library'}
          <h1>Your library</h1>
          {#if folders.length}
            <p>FluidGallery already looks in your usual photo folders. Remove any you don’t want, or add more. Your files stay where they are.</p>
          {:else if isAndroid}
            <p>Allow access to photos and videos when Android asks, and your Camera, Pictures and Movies folders are added by themselves. Your files stay where they are.</p>
          {:else}
            <p>Pick the folders where your photos and videos are. FluidGallery reads them where they are and never moves your files.</p>
          {/if}
          <div class="ob-ctl ob-lib">
            {#each folders as f}<div class="ob-folder"><Icon name="folder" size={18} /><span>{f}</span><button class="ib sm" onclick={() => removeFolder(f)} aria-label="Remove {f}" title="Remove (nothing on disk is deleted)"><Icon name="x" size={16} /></button></div>{/each}
            <button class="btn pri" onclick={addFolder}><Icon name="folder" />{folders.length ? 'Add another folder' : 'Choose a folder'}</button>
            <p class="ob-note muted">You can add or remove folders later in Settings.</p>
          </div>
        {:else if k === 'look'}
          <h1>Make it yours</h1>
          <p>Light, dark or matching your system, and a color you like.</p>
          <div class="ob-ctl">
            <div class="seg">{#each [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as [t, l]}<button class:on={(s.theme || 'system') === t} onclick={() => setSetting('theme', t)}>{l}</button>{/each}</div>
            <div class="swatches" style="margin-top:14px">
              {#each LOOKS as l}<button style="background:{l[2]}" class:on={(s.look || 'fluid') === l[0]} aria-label={l[1]} title={l[1]} onclick={() => setSettings({ look: l[0], accent: l[2], surface: l[3] === 'oled' ? 'neutral' : l[3], oled: l[3] === 'oled' })}></button>{/each}
            </div>
          </div>
        {:else}
          <h1>You’re all set</h1>
          <p>{folders.length ? 'FluidGallery is finding your photos now. They show up as they’re found.' : 'Add a folder in Settings whenever you’re ready.'} Backups, linked devices and the Hidden PIN are in the menu.</p>
        {/if}
      </div>
    </div>
  {/key}

  <div class="ob-foot">
    <button class="btn ghost" onclick={() => i--} style:visibility={i ? 'visible' : 'hidden'}>Back</button>
    <div class="ob-dots2">{#each STEPS as _, n}<button class:on={n === i} aria-label="Step {n + 1}" onclick={() => (i = n)}></button>{/each}</div>
    <button class="btn pri" onclick={next}>{k === 'welcome' ? 'Get started' : k === 'done' ? 'Open my library' : 'Continue'}<Icon name="right" size={18} /></button>
  </div>
</div>

<style>
  .onb { position: fixed; inset: 0; z-index: 80; display: flex; flex-direction: column; gap: 10px; padding: max(18px, env(safe-area-inset-top)) 28px max(18px, env(safe-area-inset-bottom)); background: radial-gradient(120% 90% at 20% 0%, color-mix(in srgb, var(--acc) 16%, var(--bg)) 0%, var(--bg) 60%); color: var(--ink); animation: obIn 0.35s ease; overflow: auto; }
  .ob-top { display: flex; justify-content: space-between; align-items: center; min-height: 34px; }
  .ob-step { font-size: 13px; color: var(--ink2); font-weight: 600; }
  .ob-body { flex: 1; display: grid; grid-template-columns: 1.1fr 1fr; gap: 40px; align-items: center; max-width: 1040px; width: 100%; margin: 0 auto; min-height: 0; animation: obStep 0.3s ease; }
  .ob-text { animation: obUp 0.5s 0.1s both; }
  .ob-text h1 { font-size: 34px; line-height: 1.15; margin: 0 0 10px; letter-spacing: -0.02em; }
  .ob-text p { font-size: 16px; color: var(--ink2); margin: 0 0 20px; max-width: 440px; }
  .ob-ctl { max-width: 460px; }
  .ob-note { font-size: 13px; margin: 10px 0 0; }
  .ob-folder { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 10px; background: var(--bg2); margin-bottom: 8px; font-size: 13px; }
  .ob-folder span { flex: 1; overflow-wrap: anywhere; }
  .ob-folder .ib { width: 30px; height: 30px; border-radius: 8px; }
  .ob-ctl.ob-lib > .btn { margin-top: 8px; }
  .ob-ctl.ob-lib > .ob-note { margin-top: 16px; }
  .ob-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; max-width: 1040px; width: 100%; margin: 0 auto; padding-top: 6px; }
  .ob-dots2 { display: flex; gap: 7px; }
  .ob-dots2 button { width: 8px; height: 8px; border-radius: 8px; background: var(--line); padding: 0; transition: width 0.25s, background 0.25s; }
  .ob-dots2 button.on { width: 24px; background: var(--acc); }
  .obv { position: relative; height: min(380px, 52vh); display: grid; place-items: center; }
  .obt { display: block; border-radius: 12px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18); }
  .ob-float { position: absolute; inset: 0; }
  .ob-float .obt { position: absolute; width: 96px; height: 96px; animation: obPop 0.6s both, obBob 5s ease-in-out infinite; }
  .ob-float .f0 { left: 4%; top: 8%; }
  .ob-float .f1 { right: 6%; top: 4%; width: 120px; height: 90px; animation-delay: 0.15s, 0.8s; }
  .ob-float .f2 { left: 0; bottom: 12%; width: 80px; height: 110px; animation-delay: 0.25s, 1.6s; }
  .ob-float .f3 { right: 2%; bottom: 6%; animation-delay: 0.35s, 2.4s; }
  .ob-float .f4 { left: 34%; top: -2%; width: 70px; height: 70px; animation-delay: 0.45s, 3.2s; }
  .ob-float .f5 { left: 40%; bottom: -2%; width: 90px; height: 68px; animation-delay: 0.55s, 4s; }
  .ob-logo { position: relative; z-index: 2; border-radius: 26px; animation: obLogo 0.8s cubic-bezier(0.2, 1.4, 0.4, 1) both; filter: drop-shadow(0 12px 30px color-mix(in srgb, var(--acc) 45%, transparent)); }
  .ob-shield { width: 140px; height: 140px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--acc) 14%, var(--bg)); color: var(--acc); animation: obPop 0.5s both, obPulse 2.4s 1.2s infinite; }
  .ob-chips { position: absolute; bottom: 0; display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
  .ob-chips .chip { animation: obUp 0.4s both; color: var(--ok); background: var(--bg); }
  .ob-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; width: min(300px, 100%); }
  .ob-grid .obt { aspect-ratio: 1; border-radius: 8px; animation: obPop 0.4s both; }
  .ob-looks { display: grid; grid-template-columns: repeat(3, 72px); gap: 16px; }
  .ob-looks i { width: 72px; height: 72px; border-radius: 22px; background: linear-gradient(135deg, var(--a), color-mix(in srgb, var(--a) 50%, #fff)); box-shadow: 0 8px 24px color-mix(in srgb, var(--a) 40%, transparent); animation: obPop 0.45s both; }
  @keyframes obIn { from { opacity: 0; } }
  @keyframes obUp { from { opacity: 0; transform: translateY(14px); } }
  @keyframes obPop { from { opacity: 0; transform: scale(0.6); } }
  @keyframes obBob { 50% { translate: 0 -10px; } }
  @keyframes obLogo { from { opacity: 0; transform: scale(0.3) rotate(-20deg); } }
  @keyframes obPulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--acc) 40%, transparent); } 70%, 100% { box-shadow: 0 0 0 26px transparent; } }
  @keyframes obStep { from { opacity: 0.4; transform: translateX(16px); } }
  @container (max-width: 760px) {
    .onb { padding-inline: 16px; }
    .ob-body { display: flex; flex-direction: column; gap: 14px; align-items: stretch; flex: 1 0 auto; }
    .obv { height: min(260px, 36vh); flex: none; }
    .ob-grid { width: min(260px, 36vh, 100%); }
    .ob-text { text-align: center; }
    .ob-text h1 { font-size: 26px; }
    .ob-text p { font-size: 15px; margin: 0 auto 16px; max-width: 340px; }
    .ob-ctl { margin: 0 auto; }
    .ob-ctl > .btn { margin: 0 auto; display: flex; }
    .ob-ctl .swatches { justify-content: center; }
    .ob-foot { display: grid; grid-template-columns: 1fr; justify-items: center; gap: 12px; }
    .ob-foot > .btn.pri { order: -1; width: 100%; max-width: 360px; justify-content: center; height: 48px; }
    .ob-foot > .btn.ghost { order: 2; }
  }
  @media (prefers-reduced-motion: reduce) { .onb, .onb * { animation: none !important; transition: none !important; } }
</style>
